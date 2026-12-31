import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import { del } from '@vercel/blob';
import type { StagedMediaRecord, VerticalCropConfig, VerticalCropRect } from './types';
import {
  ensureViralRadarWatermarkPngPath,
  VIRAL_RADAR_WATERMARK_AUTO16X9_Y,
  VIRAL_RADAR_WATERMARK_X,
  VIRAL_RADAR_WATERMARK_Y
} from './viralRadarWatermark';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pruneLocalTmpCache, safePutBlob } = require('../../../services/blobStorageManager') as {
  pruneLocalTmpCache: () => { deletedCount: number; remainingBytes: number };
  safePutBlob: (
    pathname: string,
    bodyOrFactory: () => NodeJS.ReadableStream,
    opts?: { contentType?: string }
  ) => Promise<{ url: string } | null>;
};

const execFileAsync = promisify(execFile);

const STAGE_DIR = path.join(os.tmpdir(), 'viral-radar-social-media');
const META_INDEX_PATH = path.join(STAGE_DIR, 'index.json');
const TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB

/**
 * Semáforo global de concorrência para processos FFmpeg na instância serverless/Node.
 * Evita picos de RAM/CPU (OOM) quando o usuário dispara vários cortes seguidos na Fila Turbo.
 */
const MAX_CONCURRENT_FFMPEG = Math.max(
  1,
  Math.min(4, Number(process.env.FFMPEG_MAX_CONCURRENCY) || 2)
);
let activeFfmpegJobs = 0;
const pendingFfmpegQueue: Array<() => void> = [];

export function getFfmpegConcurrencyState(): {
  active: number;
  queued: number;
  maxConcurrent: number;
} {
  return {
    active: activeFfmpegJobs,
    queued: pendingFfmpegQueue.length,
    maxConcurrent: MAX_CONCURRENT_FFMPEG
  };
}

export async function withFfmpegConcurrencyLimit<T>(task: () => Promise<T>): Promise<T> {
  if (activeFfmpegJobs >= MAX_CONCURRENT_FFMPEG) {
    await new Promise<void>((resolve) => {
      pendingFfmpegQueue.push(resolve);
    });
  }
  activeFfmpegJobs += 1;
  try {
    return await task();
  } finally {
    activeFfmpegJobs = Math.max(0, activeFfmpegJobs - 1);
    const next = pendingFfmpegQueue.shift();
    if (next) next();
  }
}

function resolveFfmpegBin(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const staticBin = require('ffmpeg-static') as string | null;
    if (staticBin && fs.existsSync(/* turbopackIgnore: true */ staticBin)) {
      return staticBin;
    }
  } catch {
    // fallback para ffmpeg do sistema
  }
  return 'ffmpeg';
}

function ensureStageDir(): void {
  fs.mkdirSync(STAGE_DIR, { recursive: true });
}

function readIndex(): Record<string, StagedMediaRecord> {
  try {
    if (!fs.existsSync(META_INDEX_PATH)) return {};
    const raw = JSON.parse(fs.readFileSync(META_INDEX_PATH, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeIndex(index: Record<string, StagedMediaRecord>): void {
  ensureStageDir();
  const tmp = `${META_INDEX_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(index, null, 2), 'utf8');
  fs.renameSync(tmp, META_INDEX_PATH);
}

export function cleanupExpiredStagedMedia(): void {
  pruneLocalTmpCache();
  const index = readIndex();
  const now = Date.now();
  let changed = false;
  for (const [id, rec] of Object.entries(index)) {
    if (rec.expiresAt <= now || !fs.existsSync(/* turbopackIgnore: true */ rec.filePath)) {
      try {
        if (fs.existsSync(/* turbopackIgnore: true */ rec.filePath)) {
          fs.unlinkSync(/* turbopackIgnore: true */ rec.filePath);
        }
      } catch {
        // ignore
      }
      delete index[id];
      changed = true;
    }
  }
  if (changed) writeIndex(index);
}

export function getPublicMediaBaseUrl(fallbackBaseUrl: string): string {
  const envBase = process.env.PUBLIC_BASE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  return (envBase || fallbackBaseUrl).replace(/\/+$/, '');
}

/**
 * Extrai duração e resolução usando a saída stderr do próprio ffmpeg (funciona com ffmpeg-static sem precisar de ffprobe).
 */
async function probeVideo(filePath: string): Promise<{
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}> {
  try {
    const ffmpegBin = resolveFfmpegBin();
    let stderr = '';
    try {
      await execFileAsync(/* turbopackIgnore: true */ ffmpegBin, ['-hide_banner', '-i', filePath]);
    } catch (e) {
      stderr = String((e as { stderr?: string })?.stderr || '');
    }

    let durationSeconds: number | null = null;
    const durMatch = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
    if (durMatch) {
      const total =
        Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
      if (Number.isFinite(total)) {
        durationSeconds = Math.round(total * 10) / 10;
      }
    }

    let width: number | null = null;
    let height: number | null = null;
    const dimMatch = /Stream\s+#\d+:\d+.*Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr);
    if (dimMatch) {
      width = Number(dimMatch[1]) || null;
      height = Number(dimMatch[2]) || null;
    }

    return { durationSeconds, width, height };
  } catch {
    return { durationSeconds: null, width: null, height: null };
  }
}

async function transcodeToMp4(inputPath: string, outputPath: string): Promise<void> {
  const ffmpegBin = resolveFfmpegBin();
  await withFfmpegConcurrencyLimit(() =>
    execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
      '-y',
      '-i',
      inputPath,
      '-r',
      '30',
      '-g',
      '60',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-profile:v',
      'main',
      '-preset',
      'ultrafast',
      '-crf',
      '22',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      outputPath
    ])
  );
}

function clampCropRect(rect: VerticalCropRect | undefined, fallback: VerticalCropRect): VerticalCropRect {
  if (!rect) return fallback;
  const w = Math.max(0.08, Math.min(1, Number(rect.w) || fallback.w));
  const h = Math.max(0.08, Math.min(1, Number(rect.h) || fallback.h));
  const x = Math.max(0, Math.min(1 - w, Number(rect.x) || 0));
  const y = Math.max(0, Math.min(1 - h, Number(rect.y) || 0));
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    w: Math.round(w * 10000) / 10000,
    h: Math.round(h * 10000) / 10000
  };
}

const MAX_OVERLAY_PNG_BYTES = 2 * 1024 * 1024; // 2 MB (restrito a camada transparente de textos + logo/marca d'água)
const MAX_TIMED_CAPTION_SPRITES = 40;
const MAX_TOTAL_CAPTION_SPRITE_BYTES = 3 * 1024 * 1024; // 3 MB somados para todos os sprites de legenda

function decodeValidatedOverlayPng(dataUrl?: string | null): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const prefix = 'data:image/png;base64,';
  if (!trimmed.startsWith(prefix)) {
    throw new Error('Camada de sobreposição inválida (permitido apenas PNG transparente gerado pelo Estúdio 9:16).');
  }
  const base64Payload = trimmed.slice(prefix.length);
  if (!base64Payload) return null;

  const buf = Buffer.from(base64Payload, 'base64');
  if (buf.byteLength === 0) return null;
  if (buf.byteLength > MAX_OVERLAY_PNG_BYTES) {
    throw new Error('A camada de texto/logo excedeu o limite máximo permitido de 2 MB.');
  }

  // Valida assinatura mágica oficial PNG (89 50 4E 47 0D 0A 1A 0A)
  if (
    buf.byteLength < 24 ||
    buf[0] !== 0x89 ||
    buf[1] !== 0x50 ||
    buf[2] !== 0x4e ||
    buf[3] !== 0x47
  ) {
    throw new Error('Arquivo de sobreposição inválido: assinatura PNG não reconhecida.');
  }

  return buf;
}

function buildCinemaFitZoneFilter(
  rect: VerticalCropRect,
  targetW: number,
  targetH: number,
  tag: string,
  extraPostFilter = ''
): string {
  const blurW = 64;
  const blurH = Math.max(36, Math.round(targetH / 16) * 2);
  const post = extraPostFilter ? `,${extraPostFilter}` : '';
  return (
    `[0:v]crop=iw*${rect.w}:ih*${rect.h}:iw*${rect.x}:ih*${rect.y},setsar=1,split=2[${tag}_bg0][${tag}_fg0];` +
    `[${tag}_bg0]scale=${blurW}:${blurH}:force_original_aspect_ratio=increase,crop=${blurW}:${blurH},boxblur=4:2,scale=${targetW}:${targetH}:flags=bicubic,drawbox=x=0:y=0:w=${targetW}:h=${targetH}:color=black@0.46:t=fill,setsar=1[${tag}_bg];` +
    `[${tag}_fg0]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[${tag}_fg];` +
    `[${tag}_bg][${tag}_fg]overlay=(W-w)/2:(H-h)/2:format=auto,setsar=1${post}[${tag}]`
  );
}

/**
 * Renderiza o corte vertical 9:16 personalizado (Split Webcam + Gameplay ou Tela Cheia),
 * com Cinema-Fit 1:1 sem distorção (suportando desde close-up até 100% da largura 16:9 com fundo blur suave),
 * sobreposição pixel-perfect de textos + logo/marca d'água (PNG 720x1280 RGBA) e ajuste de volume do áudio original via ffmpeg-static.
 * Elimina a necessidade de gravar o canvas em tempo real no navegador (evitando travamentos do MediaRecorder).
 */
export async function applyCustomVerticalCropToFile(
  filePath: string,
  cropConfig: VerticalCropConfig
): Promise<void> {
  ensureStageDir();
  const stamp = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const outPath = `${filePath}.${stamp}.crop9x16.mp4`;
  let overlayPath: string | null = null;
  const captionTempFiles: string[] = [];
  const ffmpegBin = resolveFfmpegBin();

  const defaultGameFallback: VerticalCropRect =
    cropConfig.layoutMode === 'full'
      ? { x: 0.3418, y: 0, w: 0.3164, h: 1 }
      : { x: 0.2566, y: 0, w: 0.4868, h: 1 };
  const cam = clampCropRect(cropConfig.camRect, { x: 0.025, y: 0.04, w: 0.2531, h: 0.28 });
  const game = clampCropRect(cropConfig.gameRect, defaultGameFallback);

  try {
    const overlayBuf = decodeValidatedOverlayPng(cropConfig.overlayPngDataUrl);
    if (overlayBuf) {
      overlayPath = `${filePath}.${stamp}.overlay.png`;
      fs.writeFileSync(overlayPath, overlayBuf);
    }

    const captionSpecs: Array<{
      filePath: string;
      x: number;
      y: number;
      startSec: number;
      endSec: number;
    }> = [];
    if (Array.isArray(cropConfig.timedCaptions) && cropConfig.timedCaptions.length > 0) {
      let totalCaptionBytes = 0;
      const sliced = cropConfig.timedCaptions.slice(0, MAX_TIMED_CAPTION_SPRITES);
      for (let i = 0; i < sliced.length; i += 1) {
        const item = sliced[i];
        if (!item || typeof item !== 'object') continue;
        const startSec = Math.max(0, Math.min(600, Math.round(Number(item.startSec) * 1000) / 1000));
        const endSec = Math.max(0, Math.min(600, Math.round(Number(item.endSec) * 1000) / 1000));
        if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec + 0.05) {
          continue;
        }
        const x = Math.max(0, Math.min(718, Math.round(Number(item.x) || 0)));
        const y = Math.max(0, Math.min(1278, Math.round(Number(item.y) || 0)));
        const capBuf = decodeValidatedOverlayPng(item.pngDataUrl);
        if (!capBuf) continue;
        totalCaptionBytes += capBuf.byteLength;
        if (totalCaptionBytes > MAX_TOTAL_CAPTION_SPRITE_BYTES) {
          throw new Error('As legendas dinâmicas excederam o tamanho máximo permitido de 3 MB.');
        }
        const capPath = `${filePath}.${stamp}.cap_${i}.png`;
        fs.writeFileSync(capPath, capBuf);
        captionTempFiles.push(capPath);
        captionSpecs.push({ filePath: capPath, x, y, startSec, endSec });
      }
    }

    const wmPath = ensureViralRadarWatermarkPngPath(STAGE_DIR);

    const baseFilter =
      cropConfig.layoutMode === 'full'
        ? buildCinemaFitZoneFilter(game, 720, 1280, 'base')
        : `${buildCinemaFitZoneFilter(cam, 720, 448, 'cam', 'drawbox=x=0:y=444:w=720:h=4:color=#9146ff:t=fill')};` +
          `${buildCinemaFitZoneFilter(game, 720, 832, 'game')};` +
          `[cam][game]vstack=inputs=2,setsar=1[base]`;

    const rawVol = cropConfig.clipVolume !== undefined ? Number(cropConfig.clipVolume) : 1;
    const clampedVol = Number.isFinite(rawVol)
      ? Math.max(0, Math.min(1.5, Math.round(rawVol * 1000) / 1000))
      : 1;
    const hasCustomVolume = Math.abs(clampedVol - 1) > 0.005;

    const rawTrimStart =
      cropConfig.trimStartSec !== undefined ? Number(cropConfig.trimStartSec) : 0;
    const trimStart =
      Number.isFinite(rawTrimStart) && rawTrimStart > 0.05
        ? Math.round(rawTrimStart * 1000) / 1000
        : 0;

    const rawTrimEnd =
      cropConfig.trimEndSec !== undefined ? Number(cropConfig.trimEndSec) : Number.NaN;
    const trimDuration =
      Number.isFinite(rawTrimEnd) && rawTrimEnd > trimStart + 0.5
        ? Math.round((rawTrimEnd - trimStart) * 1000) / 1000
        : null;

    const inputArgs: string[] = [
      ...(trimStart > 0 ? ['-ss', String(trimStart)] : []),
      ...(trimDuration !== null ? ['-t', String(trimDuration)] : []),
      '-i',
      filePath
    ];

    let nextInputIdx = 1;
    const filterParts: string[] = [baseFilter];
    let currentLabel = 'base';

    if (overlayPath) {
      const ovIdx = nextInputIdx++;
      inputArgs.push('-i', overlayPath);
      filterParts.push(`[${ovIdx}:v]scale=720:1280,format=rgba[ov]`);
      filterParts.push(`[${currentLabel}][ov]overlay=0:0:format=auto[uov]`);
      currentLabel = 'uov';
    }

    for (let i = 0; i < captionSpecs.length; i += 1) {
      const cap = captionSpecs[i];
      const capIdx = nextInputIdx++;
      inputArgs.push('-i', cap.filePath);
      const nextLabel = `capv${i}`;
      filterParts.push(`[${capIdx}:v]format=rgba[capimg${i}]`);
      filterParts.push(
        `[${currentLabel}][capimg${i}]overlay=${cap.x}:${cap.y}:enable='between(t,${cap.startSec},${cap.endSec})':format=auto[${nextLabel}]`
      );
      currentLabel = nextLabel;
    }

    const wmIdx = nextInputIdx++;
    inputArgs.push('-i', wmPath);
    filterParts.push(`[${wmIdx}:v]format=rgba[wm]`);
    filterParts.push(
      `[${currentLabel}][wm]overlay=${VIRAL_RADAR_WATERMARK_X}:${VIRAL_RADAR_WATERMARK_Y}:format=auto,setsar=1[v]`
    );

    const filterComplex = filterParts.join(';');
    const outputTrimArgs = trimDuration !== null ? ['-t', String(trimDuration)] : [];
    const audioFilterArgs = hasCustomVolume ? ['-af', `volume=${clampedVol}`] : [];

    await withFfmpegConcurrencyLimit(() =>
      execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
        '-y',
        ...inputArgs,
        '-filter_complex',
        filterComplex,
        '-map',
        '[v]',
        '-map',
        '0:a?',
        ...audioFilterArgs,
        ...outputTrimArgs,
        '-r',
        '30',
        '-g',
        '60',
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-profile:v',
        'main',
        '-preset',
        'ultrafast',
        '-crf',
        '22',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        outPath
      ])
    );
    fs.renameSync(outPath, filePath);
  } catch (err) {
    if (fs.existsSync(/* turbopackIgnore: true */ outPath)) {
      try {
        fs.unlinkSync(/* turbopackIgnore: true */ outPath);
      } catch {
        // ignore
      }
    }
    throw err;
  } finally {
    for (const tmpImg of [overlayPath, ...captionTempFiles]) {
      if (tmpImg && fs.existsSync(/* turbopackIgnore: true */ tmpImg)) {
        try {
          fs.unlinkSync(/* turbopackIgnore: true */ tmpImg);
        } catch {
          // ignore
        }
      }
    }
  }
}

export async function stageVideoFromStream(params: {
  userId: string;
  stream: Readable;
  originalName: string;
  mimeType: string;
  publicBaseUrl: string;
  existingPublicBlobUrl?: string;
  cropConfig?: VerticalCropConfig | null;
  skipBlobUpload?: boolean;
}): Promise<StagedMediaRecord> {
  cleanupExpiredStagedMedia();
  ensureStageDir();

  const id = `med_${crypto.randomBytes(12).toString('hex')}`;
  const isWebm =
    params.mimeType.includes('webm') || params.originalName.toLowerCase().endsWith('.webm');
  const rawExt = isWebm ? '.webm' : '.mp4';
  const rawPath = path.join(STAGE_DIR, `${id}_raw${rawExt}`);
  const finalPath = path.join(STAGE_DIR, `${id}.mp4`);

  let bytesWritten = 0;
  const writeStream = fs.createWriteStream(rawPath);
  params.stream.on('data', (chunk: Buffer) => {
    bytesWritten += chunk.length;
    if (bytesWritten > MAX_VIDEO_BYTES) {
      params.stream.destroy(new Error('Vídeo excede o limite máximo de 250 MB.'));
    }
  });

  try {
    await pipeline(params.stream, writeStream);

    if (params.cropConfig) {
      fs.renameSync(rawPath, finalPath);
      await applyCustomVerticalCropToFile(finalPath, params.cropConfig);
    } else if (isWebm) {
      await transcodeToMp4(rawPath, finalPath);
      fs.unlinkSync(/* turbopackIgnore: true */ rawPath);
    } else {
      fs.renameSync(rawPath, finalPath);
    }
  } catch (err) {
    for (const p of [rawPath, finalPath]) {
      if (fs.existsSync(/* turbopackIgnore: true */ p)) {
        try {
          fs.unlinkSync(/* turbopackIgnore: true */ p);
        } catch {
          // ignore
        }
      }
    }
    throw err;
  }

  const stat = fs.statSync(finalPath);
  const probe = await probeVideo(finalPath);
  const now = Date.now();

  let publicUrl = `${params.publicBaseUrl.replace(/\/+$/, '')}/api/integrations/media/${id}`;

  const hasWatermark = Boolean(params.cropConfig);
  const wasTransformed = isWebm || hasWatermark;
  if (!wasTransformed && params.existingPublicBlobUrl?.includes('.blob.vercel-storage.com')) {
    publicUrl = params.existingPublicBlobUrl;
  } else if (!params.skipBlobUpload && process.env.BLOB_READ_WRITE_TOKEN) {
    const blobSuffix = hasWatermark ? '_vrwm.mp4' : '.mp4';
    const uploaded = await safePutBlob(
      `social-staged/${id}${blobSuffix}`,
      () => fs.createReadStream(finalPath),
      { contentType: 'video/mp4' }
    );
    if (uploaded?.url) {
      publicUrl = uploaded.url;
    }

    if (isWebm && params.existingPublicBlobUrl?.includes('.blob.vercel-storage.com')) {
      await del(params.existingPublicBlobUrl).catch(() => {});
    }
  }

  const record: StagedMediaRecord = {
    id,
    userId: params.userId,
    filePath: finalPath,
    fileName: `${id}.mp4`,
    mimeType: 'video/mp4',
    sizeBytes: stat.size,
    durationSeconds: probe.durationSeconds,
    width: probe.width,
    height: probe.height,
    publicUrl,
    watermarked: hasWatermark,
    createdAt: now,
    expiresAt: now + TTL_MS
  };

  const index = readIndex();
  index[id] = record;
  writeIndex(index);
  return record;
}

export async function stageVideoFromUrl(params: {
  userId: string;
  videoUrl: string;
  cookieHeader?: string;
  publicBaseUrl: string;
  cropConfig?: VerticalCropConfig | null;
  skipBlobUpload?: boolean;
}): Promise<StagedMediaRecord> {
  const parsed = new URL(params.videoUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL de vídeo inválida.');
  }

  const headers: Record<string, string> = {};
  if (params.cookieHeader && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
    headers.cookie = params.cookieHeader;
  }

  const res = await fetch(params.videoUrl, {
    headers,
    signal: AbortSignal.timeout(45_000)
  });
  if (!res.ok || !res.body) {
    throw new Error(`Não foi possível baixar o vídeo do clipe (HTTP ${res.status}).`);
  }

  const contentType = res.headers.get('content-type') || 'video/mp4';
  const pathnameLower = parsed.pathname.toLowerCase();
  const originalName = pathnameLower.endsWith('.webm') ? 'clip.webm' : 'clip.mp4';
  const isBlobUrl = parsed.hostname.endsWith('.blob.vercel-storage.com');

  const nodeStream = Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream);
  return stageVideoFromStream({
    userId: params.userId,
    stream: nodeStream,
    originalName,
    mimeType: contentType,
    publicBaseUrl: params.publicBaseUrl,
    existingPublicBlobUrl: isBlobUrl ? params.videoUrl : undefined,
    cropConfig: params.cropConfig,
    skipBlobUpload: params.skipBlobUpload
  });
}

export function getStagedMedia(id: string): StagedMediaRecord | null {
  if (!/^med_[a-f0-9]{24}$/.test(id)) return null;
  const index = readIndex();
  const rec = index[id];
  if (!rec) return null;
  if (rec.expiresAt <= Date.now() || !fs.existsSync(/* turbopackIgnore: true */ rec.filePath)) {
    return null;
  }
  return rec;
}

/**
 * Re-hidrata o arquivo MP4 em /tmp a partir do Vercel Blob caso a rota /publish rode em outra instância serverless.
 */
export async function ensureStagedMediaAvailable(
  id: string,
  userId: string,
  fallbackMedia?: Partial<StagedMediaRecord>
): Promise<StagedMediaRecord | null> {
  const local = getStagedMedia(id);
  if (local && local.userId === userId) return local;

  const blobUrl = fallbackMedia?.publicUrl;
  if (
    !blobUrl ||
    !blobUrl.startsWith('https://') ||
    !blobUrl.includes('.blob.vercel-storage.com/')
  ) {
    return null;
  }

  ensureStageDir();
  const finalPath = path.join(STAGE_DIR, `${id}.mp4`);
  const res = await fetch(blobUrl);
  if (!res.ok || !res.body) return null;

  await pipeline(
    Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream),
    fs.createWriteStream(finalPath)
  );
  const stat = fs.statSync(finalPath);
  const now = Date.now();
  const hydrated: StagedMediaRecord = {
    id,
    userId,
    filePath: finalPath,
    fileName: `${id}.mp4`,
    mimeType: 'video/mp4',
    sizeBytes: stat.size,
    durationSeconds: fallbackMedia?.durationSeconds ?? null,
    width: fallbackMedia?.width ?? null,
    height: fallbackMedia?.height ?? null,
    publicUrl: blobUrl,
    watermarked: Boolean(fallbackMedia?.watermarked) || blobUrl.includes('_vrwm.mp4'),
    createdAt: now,
    expiresAt: now + TTL_MS
  };

  const index = readIndex();
  index[id] = hydrated;
  writeIndex(index);
  return hydrated;
}

export async function cleanupRemoteBlobIfTemporary(publicUrl: string): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  if (publicUrl.includes('.blob.vercel-storage.com/social-staged/')) {
    await del(publicUrl).catch(() => {});
  }
}

/**
 * Garante que o arquivo MP4 esteja estritamente na proporção vertical 9:16 (720x1280, SAR 1:1, DAR 9:16)
 * com átomo `moov` (+faststart) válido — requisito obrigatório para o YouTube classificar o upload como YouTube Short.
 * - Se o vídeo de entrada for horizontal/quadrado (ex.: clipe 16:9 vindo direto do card), compõe automaticamente
 *   um quadro vertical 9:16 com fundo desfocado suave + vídeo centralizado nítido.
 * - Se já vier vertical do Editor 9:16 (ex.: fMP4 do MediaRecorder sem header de duração), normaliza container,
 *   SAR 1:1 e duração (incluindo corte seguro em 59.5s quando o clipe de 60s da Twitch vier com 60.03s).
 */
export async function ensureVerticalShortMedia(
  media: StagedMediaRecord,
  options?: {
    maxDurationSeconds?: number;
    trimNearSixtySeconds?: boolean;
    syncPublicBlob?: boolean;
  }
): Promise<StagedMediaRecord> {
  const probe = await probeVideo(media.filePath);
  const width = probe.width ?? media.width;
  const height = probe.height ?? media.height;
  const duration = probe.durationSeconds ?? media.durationSeconds;

  const isNotVertical = !width || !height || width >= height;
  const missingDuration = duration == null;
  const trim60 = Boolean(
    options?.trimNearSixtySeconds && duration != null && duration >= 59.5 && duration <= 62.5
  );
  const trimMax = Boolean(
    options?.maxDurationSeconds && duration != null && duration > options.maxDurationSeconds
  );
  const needsWatermark = !media.watermarked;

  if (!isNotVertical && !missingDuration && !trim60 && !trimMax && !needsWatermark) {
    return {
      ...media,
      width,
      height,
      durationSeconds: duration,
      watermarked: true
    };
  }

  ensureStageDir();
  const outPath = path.join(STAGE_DIR, `${media.id}_vertical_${Date.now()}.mp4`);
  const ffmpegBin = resolveFfmpegBin();
  const wmPath = needsWatermark ? ensureViralRadarWatermarkPngPath(STAGE_DIR) : null;

  const durationArgs: string[] = [];
  if (trim60) {
    durationArgs.push('-t', '59.5');
  } else if (trimMax && options?.maxDurationSeconds) {
    durationArgs.push('-t', String(options.maxDurationSeconds));
  }

  try {
    if (isNotVertical) {
      const filterComplex = wmPath
        ? '[0:v]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,boxblur=8:2,eq=brightness=-0.16,scale=720:1280[bg];' +
          '[0:v]scale=720:-2:force_original_aspect_ratio=decrease[fg];' +
          '[bg][fg]overlay=(W-w)/2:(H-h)/2[composed];' +
          `[1:v]format=rgba[wm];[composed][wm]overlay=${VIRAL_RADAR_WATERMARK_X}:${VIRAL_RADAR_WATERMARK_AUTO16X9_Y}:format=auto,setsar=1[v]`
        : '[0:v]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,boxblur=8:2,eq=brightness=-0.16,scale=720:1280[bg];' +
          '[0:v]scale=720:-2:force_original_aspect_ratio=decrease[fg];' +
          '[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]';

      const inputs = wmPath ? ['-i', media.filePath, '-i', wmPath] : ['-i', media.filePath];

      await withFfmpegConcurrencyLimit(() =>
        execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
          '-y',
          ...inputs,
          ...durationArgs,
          '-filter_complex',
          filterComplex,
          '-map',
          '[v]',
          '-map',
          '0:a?',
          '-r',
          '30',
          '-g',
          '60',
          '-c:v',
          'libx264',
          '-threads',
          '2',
          '-profile:v',
          'main',
          '-preset',
          'ultrafast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          outPath
        ])
      );
    } else if (wmPath) {
      const filterComplex =
        'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black[base];' +
        `[1:v]format=rgba[wm];[base][wm]overlay=${VIRAL_RADAR_WATERMARK_X}:${VIRAL_RADAR_WATERMARK_Y}:format=auto,setsar=1[v]`;

      await withFfmpegConcurrencyLimit(() =>
        execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
          '-y',
          '-i',
          media.filePath,
          '-i',
          wmPath,
          ...durationArgs,
          '-filter_complex',
          `[0:v]${filterComplex}`,
          '-map',
          '[v]',
          '-map',
          '0:a?',
          '-r',
          '30',
          '-g',
          '60',
          '-c:v',
          'libx264',
          '-threads',
          '2',
          '-profile:v',
          'main',
          '-preset',
          'ultrafast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          outPath
        ])
      );
    } else {
      await withFfmpegConcurrencyLimit(() =>
        execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
          '-y',
          '-i',
          media.filePath,
          ...durationArgs,
          '-vf',
          'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,setsar=1',
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          '-r',
          '30',
          '-g',
          '60',
          '-c:v',
          'libx264',
          '-threads',
          '2',
          '-profile:v',
          'main',
          '-preset',
          'ultrafast',
          '-crf',
          '22',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          outPath
        ])
      );
    }

    fs.renameSync(outPath, media.filePath);
  } catch (err) {
    if (fs.existsSync(/* turbopackIgnore: true */ outPath)) {
      try {
        fs.unlinkSync(/* turbopackIgnore: true */ outPath);
      } catch {
        // ignore
      }
    }
    throw err;
  }

  const stat = fs.statSync(media.filePath);
  const nextProbe = await probeVideo(media.filePath);
  let nextPublicUrl = media.publicUrl;

  const shouldSyncBlob =
    Boolean(options?.syncPublicBlob) || media.publicUrl.includes('.blob.vercel-storage.com');
  if (shouldSyncBlob && process.env.BLOB_READ_WRITE_TOKEN) {
    const uploaded = await safePutBlob(
      `social-staged/${media.id}_vrwm.mp4`,
      () => fs.createReadStream(media.filePath),
      { contentType: 'video/mp4' }
    );
    if (uploaded?.url) {
      if (
        media.publicUrl.includes('.blob.vercel-storage.com/social-staged/') &&
        media.publicUrl !== uploaded.url
      ) {
        await del(media.publicUrl).catch(() => {});
      }
      nextPublicUrl = uploaded.url;
    }
  }

  const updated: StagedMediaRecord = {
    ...media,
    sizeBytes: stat.size,
    width: nextProbe.width ?? 720,
    height: nextProbe.height ?? 1280,
    durationSeconds: nextProbe.durationSeconds ?? duration,
    publicUrl: nextPublicUrl,
    watermarked: true
  };

  const index = readIndex();
  index[media.id] = updated;
  writeIndex(index);
  return updated;
}
