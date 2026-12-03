import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

/**
 * Temporary staging for rendered 9:16 videos. Postiz (via treg.to) only ingests media from a
 * public HTTPS URL, so a Blob uploaded by the editor is stored here and exposed at
 * `${PUBLIC_BASE_URL}/api/treg/media/<file>` until Postiz copies it.
 */
export const STAGING_DIR = path.join(os.tmpdir(), 'viral-radar-tiktok');
const STAGING_TTL_MS = 2 * 60 * 60 * 1000;
const SAFE_FILE_REGEX = /^[a-f0-9-]{36}\.(mp4|webm|mov)$/;

export function getPublicBaseUrl(): string | null {
  const raw = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (!raw || !/^https:\/\//i.test(raw)) return null;
  return raw;
}

export function isSafeStagedFileName(name: string): boolean {
  return SAFE_FILE_REGEX.test(name);
}

export function extensionForMime(mime: string): 'mp4' | 'webm' | 'mov' {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('quicktime')) return 'mov';
  return 'mp4';
}

export function mimeForFile(name: string): string {
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  return 'video/mp4';
}

async function cleanupOldFiles(): Promise<void> {
  try {
    const entries = await fs.readdir(STAGING_DIR);
    const now = Date.now();
    await Promise.all(
      entries.map(async (entry) => {
        const full = path.join(STAGING_DIR, entry);
        const stat = await fs.stat(full).catch(() => null);
        if (stat && now - stat.mtimeMs > STAGING_TTL_MS) {
          await fs.unlink(full).catch(() => {});
        }
      })
    );
  } catch {
    // directory may not exist yet
  }
}

export async function stageVideoBuffer(buffer: Buffer, mime: string): Promise<string> {
  await fs.mkdir(STAGING_DIR, { recursive: true });
  await cleanupOldFiles();
  const fileName = `${crypto.randomUUID()}.${extensionForMime(mime)}`;
  await fs.writeFile(path.join(STAGING_DIR, fileName), buffer);
  return fileName;
}

export async function readStagedFile(fileName: string): Promise<Buffer | null> {
  if (!isSafeStagedFileName(fileName)) return null;
  try {
    return await fs.readFile(path.join(STAGING_DIR, fileName));
  } catch {
    return null;
  }
}
