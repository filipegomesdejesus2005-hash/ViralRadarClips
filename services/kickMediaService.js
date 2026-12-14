const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pruneLocalTmpCache, safePutBlob } = require('./blobStorageManager');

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

function remuxHlsToMp4(sourceUrl, outputPath) {
  return new Promise((resolve, reject) => {
    const tempPath = `${outputPath}.${Date.now()}.tmp.mp4`;
    const args = [
      '-y',
      '-loglevel', 'error',
      '-i', sourceUrl,
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-c', 'copy',
      '-movflags', '+faststart',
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
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        reject(new Error(`ffmpeg retornou código ${code}: ${stderr.trim() || 'erro desconhecido'}`));
      }
    });
  });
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

    if (Number.isNaN(start) || Number.isNaN(end) || start >= fileSize || end >= fileSize || start > end) {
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
   * @param {{ kickUnofficialApi: import('./kickUnofficialApi').KickUnofficialApi, cacheDir?: string }} options
   */
  constructor({ kickUnofficialApi, cacheDir = DEFAULT_CACHE_DIR }) {
    this.kickUnofficialApi = kickUnofficialApi;
    this.cacheDir = cacheDir;
    this.inFlightRemux = new Map();
    this.blobUrlCache = new Map();
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  async ensureBlobMp4Url(clipId) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
    const safeId = sanitizeSlugForFilename(clipId);
    const cachedBlob = this.blobUrlCache.get(safeId);
    if (cachedBlob && Date.now() - cachedBlob.ts < DEFAULT_TTL_MS) {
      return cachedBlob.url;
    }

    const localPath = await this.ensureMp4File(clipId);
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

  async ensureMp4File(clipId) {
    const safeId = sanitizeSlugForFilename(clipId);
    const cachedPath = path.join(this.cacheDir, `${safeId}.mp4`);

    if (fs.existsSync(cachedPath)) {
      const now = new Date();
      fs.utimesSync(cachedPath, now, now);
      return cachedPath;
    }

    if (this.inFlightRemux.has(safeId)) {
      return this.inFlightRemux.get(safeId);
    }

    const job = (async () => {
      this.cleanupOldCache();
      const detail = await this.kickUnofficialApi.getClipDetail(clipId);
      const mediaUrl = detail?.video_url;
      if (!mediaUrl) return null;

      if (/\.mp4(\?|$)/i.test(mediaUrl)) {
        const mp4Res = await fetch(mediaUrl, { signal: AbortSignal.timeout(20000) });
        if (!mp4Res.ok) {
          throw new Error(`CDN Kick retornou HTTP ${mp4Res.status}`);
        }
        const buffer = Buffer.from(await mp4Res.arrayBuffer());
        fs.writeFileSync(cachedPath, buffer);
        return cachedPath;
      }

      await remuxHlsToMp4(mediaUrl, cachedPath);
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
  sanitizeSlugForFilename,
  streamLocalMp4WithRange
};
