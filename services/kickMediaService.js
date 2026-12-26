const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { spawn } = require('child_process');
const {
  isBlobStorageAvailable,
  pruneLocalTmpCache,
  safePutBlob
} = require('./blobStorageManager');

const DEFAULT_CACHE_DIR = path.join(os.tmpdir(), 'radar-kick-clips-cache');
const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutos

function resolveFfmpegBin() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const staticBin = require('ffmpeg-static');
    if (staticBin && fs.existsSync(staticBin)) {
      return staticBin;
    }
  } catch {
    // fallback to system ffmpeg
  }
  return 'ffmpeg';
}

function sanitizeSlugForFilename(slug) {
  return String(slug).replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Valida estritamente URLs de mídia da CDN oficial da Kick para evitar qualquer risco de SSRF.
 */
function sanitizeKickCdnMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host === 'clips.kick.com' || host === 'stream.kick.com' || host.endsWith('.kick.com')) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function runFfmpegRemux(inputSource, outputPath, extraInputArgs = []) {
  return new Promise((resolve, reject) => {
    const tempPath = `${outputPath}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp.mp4`;
    const args = [
      '-y',
      '-loglevel',
      'error',
      ...extraInputArgs,
      '-i',
      inputSource,
      '-sn',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      tempPath
    ];

    const proc = spawn(/* turbopackIgnore: true */ resolveFfmpegBin(), args);
    let stderr = '';

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('error', (err) => {
      reject(new Error(`Falha ao iniciar ffmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(tempPath)) {
        fs.renameSync(tempPath, outputPath);
        resolve(outputPath);
      } else {
        if (fs.existsSync(tempPath)) {
          try {
            fs.unlinkSync(tempPath);
          } catch {
            // ignore
          }
        }
        reject(new Error(`ffmpeg retornou código ${code}: ${stderr.trim() || 'erro desconhecido'}`));
      }
    });
  });
}

/**
 * Resolve o master.m3u8 da Kick diretamente para a variante de maior qualidade (ex.: playlist.m3u8 1080p60),
 * ignorando playlists de legendas (#EXT-X-MEDIA:TYPE=SUBTITLES) que podem falhar em clipes recém-criados.
 * Quando todos os segmentos apontam para um único arquivo .ts (formato ByteRange da Kick), baixa o .ts em
 * 1 única requisição HTTPS rápida e faz remux local instantâneo para MP4.
 */
async function remuxHlsToMp4(sourceUrl, outputPath, fetchImpl = fetch) {
  let effectivePlaylistUrl = sourceUrl;

  try {
    const masterRes = await fetchImpl(sourceUrl, { signal: AbortSignal.timeout(12000) });
    if (masterRes.ok) {
      const masterText = await masterRes.text();
      if (masterText.includes('#EXT-X-STREAM-INF')) {
        const lines = masterText.split(/\r?\n/);
        let bestBandwidth = -1;
        let bestVariantUri = '';

        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i].trim();
          if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
          const bwMatch = /BANDWIDTH=(\d+)/i.exec(line);
          const bw = bwMatch ? Number(bwMatch[1]) : 0;
          for (let j = i + 1; j < lines.length; j += 1) {
            const candidate = lines[j].trim();
            if (!candidate) continue;
            if (candidate.startsWith('#')) break;
            if (bw >= bestBandwidth) {
              bestBandwidth = bw;
              bestVariantUri = candidate;
            }
            break;
          }
        }

        if (bestVariantUri) {
          effectivePlaylistUrl = new URL(bestVariantUri, sourceUrl).toString();
        }
      }

      // Verifica se a playlist variante usa um único arquivo .ts com #EXT-X-BYTERANGE
      const variantText =
        effectivePlaylistUrl === sourceUrl
          ? masterText
          : await fetchImpl(effectivePlaylistUrl, { signal: AbortSignal.timeout(12000) }).then(
              (r) => (r.ok ? r.text() : '')
            );

      if (variantText && !variantText.includes('#EXT-X-MAP:')) {
        const segmentUris = new Set();
        for (const rawLine of variantText.split(/\r?\n/)) {
          const trimmed = rawLine.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          segmentUris.add(trimmed);
          if (segmentUris.size > 1) break;
        }

        if (segmentUris.size === 1) {
          const [onlyUri] = Array.from(segmentUris);
          if (/\.ts(\?|$)/i.test(onlyUri)) {
            const singleTsUrl = new URL(onlyUri, effectivePlaylistUrl).toString();
            const rawTsPath = `${outputPath}.${Date.now()}.raw.ts`;
            try {
              const tsRes = await fetchImpl(singleTsUrl, { signal: AbortSignal.timeout(25000) });
              if (tsRes.ok && tsRes.body) {
                await pipeline(Readable.fromWeb(tsRes.body), fs.createWriteStream(rawTsPath));
                await runFfmpegRemux(rawTsPath, outputPath);
                return outputPath;
              }
            } catch {
              // fallback para remux via URL da playlist
            } finally {
              if (fs.existsSync(rawTsPath)) {
                try {
                  fs.unlinkSync(rawTsPath);
                } catch {
                  // ignore
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // fallback direto para o FFmpeg HLS demuxer
  }

  return runFfmpegRemux(effectivePlaylistUrl, outputPath);
}

function streamLocalMp4WithRange(filePath, req, res, downloadFilename = null) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (downloadFilename) {
    res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
  }

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start >= fileSize ||
      end >= fileSize ||
      start > end
    ) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', chunkSize);
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.status(200);
  res.setHeader('Content-Length', fileSize);
  fs.createReadStream(filePath).pipe(res);
}

class KickMediaService {
  /**
   * @param {{ kickUnofficialApi: import('./kickUnofficialApi').KickUnofficialApi, cacheDir?: string, fetchImpl?: typeof fetch }} options
   */
  constructor({ kickUnofficialApi, cacheDir = DEFAULT_CACHE_DIR, fetchImpl = fetch }) {
    this.kickUnofficialApi = kickUnofficialApi;
    this.cacheDir = cacheDir;
    this.fetchImpl = fetchImpl;
    this.inFlightRemux = new Map();
    this.blobUrlCache = new Map();
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  async ensureBlobMp4Url(clipId, mediaUrlHint = null) {
    if (!isBlobStorageAvailable()) return null;
    const safeId = sanitizeSlugForFilename(clipId);
    const cachedBlob = this.blobUrlCache.get(safeId);
    if (cachedBlob && Date.now() - cachedBlob.ts < DEFAULT_TTL_MS) {
      return cachedBlob.url;
    }

    const localPath = await this.ensureMp4File(clipId, mediaUrlHint);
    if (!localPath) return null;

    const uploaded = await safePutBlob(
      `clips-cache/kick-${safeId}.mp4`,
      () => fs.createReadStream(localPath),
      { contentType: 'video/mp4' }
    );
    if (!uploaded?.url) return null;

    this.blobUrlCache.set(safeId, { url: uploaded.url, ts: Date.now() });
    return uploaded.url;
  }

  cleanupOldCache() {
    pruneLocalTmpCache();
    try {
      const now = Date.now();
      for (const file of fs.readdirSync(this.cacheDir)) {
        const fullPath = path.join(this.cacheDir, file);
        const stat = fs.statSync(fullPath);
        if (now - stat.mtimeMs > DEFAULT_TTL_MS) {
          fs.unlinkSync(fullPath);
        }
      }
    } catch (err) {
      console.warn('Falha ao limpar cache temporário da Kick:', err.message);
    }
  }

  async ensureMp4File(clipId, mediaUrlHint = null) {
    const safeId = sanitizeSlugForFilename(clipId);
    const cachedPath = path.join(this.cacheDir, `${safeId}.mp4`);

    if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 0) {
      const now = new Date();
      fs.utimesSync(cachedPath, now, now);
      return cachedPath;
    }

    if (this.inFlightRemux.has(safeId)) {
      return this.inFlightRemux.get(safeId);
    }

    const job = (async () => {
      this.cleanupOldCache();
      let mediaUrl = sanitizeKickCdnMediaUrl(mediaUrlHint);
      if (!mediaUrl) {
        const detail = await this.kickUnofficialApi.getClipDetail(clipId);
        mediaUrl = detail?.video_url || '';
      }
      if (!mediaUrl) return null;

      if (/\.mp4(\?|$)/i.test(mediaUrl)) {
        const mp4Res = await this.fetchImpl(mediaUrl, { signal: AbortSignal.timeout(20000) });
        if (!mp4Res.ok) {
          throw new Error(`CDN Kick retornou HTTP ${mp4Res.status}`);
        }
        const buffer = Buffer.from(await mp4Res.arrayBuffer());
        fs.writeFileSync(cachedPath, buffer);
        return cachedPath;
      }

      await remuxHlsToMp4(mediaUrl, cachedPath, this.fetchImpl);
      return cachedPath;
    })().finally(() => {
      this.inFlightRemux.delete(safeId);
    });

    this.inFlightRemux.set(safeId, job);
    return job;
  }
}

module.exports = {
  KickMediaService,
  sanitizeKickCdnMediaUrl,
  sanitizeSlugForFilename,
  streamLocalMp4WithRange
};
