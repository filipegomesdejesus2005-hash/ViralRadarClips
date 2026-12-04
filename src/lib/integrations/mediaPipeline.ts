import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import type { StagedMediaRecord } from './types';

const execFileAsync = promisify(execFile);

const STAGE_DIR = path.join(os.tmpdir(), 'viral-radar-social-media');
const META_INDEX_PATH = path.join(STAGE_DIR, 'index.json');
const TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB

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
  const index = readIndex();
  const now = Date.now();
  let changed = false;
  for (const [id, rec] of Object.entries(index)) {
    if (rec.expiresAt <= now || !fs.existsSync(rec.filePath)) {
      try {
        if (fs.existsSync(rec.filePath)) fs.unlinkSync(rec.filePath);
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

async function probeVideo(filePath: string): Promise<{
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:format=duration',
      '-of',
      'json',
      filePath
    ]);
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const stream = parsed.streams?.[0];
    const duration = parsed.format?.duration ? Number(parsed.format.duration) : null;
    return {
      durationSeconds: duration && Number.isFinite(duration) ? Math.round(duration * 10) / 10 : null,
      width: stream?.width || null,
      height: stream?.height || null
    };
  } catch {
    return { durationSeconds: null, width: null, height: null };
  }
}

async function transcodeToMp4(inputPath: string, outputPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    outputPath
  ]);
}

export async function stageVideoFromStream(params: {
  userId: string;
  stream: Readable;
  originalName: string;
  mimeType: string;
  publicBaseUrl: string;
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

    if (isWebm) {
      await transcodeToMp4(rawPath, finalPath);
      fs.unlinkSync(rawPath);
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
    publicUrl: `${params.publicBaseUrl.replace(/\/+$/, '')}/api/integrations/media/${id}`,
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
}): Promise<StagedMediaRecord> {
  const parsed = new URL(params.videoUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('URL de vídeo inválida.');
  }

  const headers: Record<string, string> = {};
  if (params.cookieHeader && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
    headers.cookie = params.cookieHeader;
  }

  const res = await fetch(params.videoUrl, { headers });
  if (!res.ok || !res.body) {
    throw new Error(`Não foi possível baixar o vídeo do clipe (HTTP ${res.status}).`);
  }

  const contentType = res.headers.get('content-type') || 'video/mp4';
  const nodeStream = Readable.fromWeb(res.body as unknown as import('stream/web').ReadableStream);
  return stageVideoFromStream({
    userId: params.userId,
    stream: nodeStream,
    originalName: 'clip.mp4',
    mimeType: contentType,
    publicBaseUrl: params.publicBaseUrl
  });
}

export function getStagedMedia(id: string): StagedMediaRecord | null {
  if (!/^med_[a-f0-9]{24}$/.test(id)) return null;
  const index = readIndex();
  const rec = index[id];
  if (!rec) return null;
  if (rec.expiresAt <= Date.now() || !fs.existsSync(rec.filePath)) {
    return null;
  }
  return rec;
}
