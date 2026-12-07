const fs = require('fs');
const os = require('os');
const path = require('path');
const { del, list, put } = require('@vercel/blob');

// Limites proativos para o Vercel Blob (plano Hobby = 1 GB máx -> limpa ao passar de 250 MB até baixar para 100 MB)
const DEFAULT_MAX_BYTES = 250 * 1024 * 1024; // 250 MB
const TARGET_AFTER_PRUNE_BYTES = 100 * 1024 * 1024; // 100 MB
const DEFAULT_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutos
const PRUNE_CHECK_INTERVAL_MS = 20 * 1000; // no máx 20s entre verificações
const MAX_WRITES_BEFORE_CHECK = 2; // ou a cada 2 uploads de vídeo

// Limites proativos para o disco /tmp das Functions serverless (limite Vercel = 512 MB -> limpa ao passar de 200 MB até 80 MB)
const TMP_MAX_BYTES = 200 * 1024 * 1024; // 200 MB
const TMP_TARGET_BYTES = 80 * 1024 * 1024; // 80 MB
const TMP_CACHE_DIRS = [
  path.join(os.tmpdir(), 'radar-kick-clips-cache'),
  path.join(os.tmpdir(), 'viral-radar-social-media'),
  path.join(os.tmpdir(), 'treg-media')
];

let lastPruneCheckAt = 0;
let writesSinceLastPrune = 0;
let activePrunePromise = null;

function isTemporaryCachePathname(pathname) {
  return (
    pathname.startsWith('clips-cache/') ||
    pathname.startsWith('social-staged/') ||
    pathname.startsWith('social-uploads/') ||
    pathname.startsWith('instagram-uploads/') ||
    pathname.startsWith('treg-uploads/') ||
    pathname.startsWith('publish-jobs/')
  );
}

/**
 * Limpa automaticamente os diretórios temporários em /tmp quando enchem (> 200 MB) ou expiram (> 15 min),
 * evitando erro ENOSPC no limite de 512 MB das Functions serverless.
 */
function pruneLocalTmpCache(options = {}) {
  const maxBytes = options.maxBytes ?? TMP_MAX_BYTES;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const forceAll = Boolean(options.forceAll);
  const now = Date.now();

  const survivors = [];
  let deletedCount = 0;

  for (const dir of TMP_CACHE_DIRS) {
    try {
      if (!fs.existsSync(/* turbopackIgnore: true */ dir)) continue;
      for (const entry of fs.readdirSync(/* turbopackIgnore: true */ dir)) {
        if (entry === 'index.json') continue;
        const fullPath = path.join(dir, entry);
        try {
          const stat = fs.statSync(/* turbopackIgnore: true */ fullPath);
          if (!stat.isFile()) continue;
          const ageMs = now - stat.mtimeMs;
          if (forceAll || ageMs > maxAgeMs) {
            fs.unlinkSync(/* turbopackIgnore: true */ fullPath);
            deletedCount++;
          } else {
            survivors.push({ fullPath, size: stat.size, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // ignore race condition on concurrent unlink
        }
      }
    } catch {
      // ignore inaccessible dir
    }
  }

  let remainingBytes = survivors.reduce((acc, f) => acc + f.size, 0);
  if (remainingBytes > maxBytes) {
    survivors.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const file of survivors) {
      if (remainingBytes <= TMP_TARGET_BYTES) break;
      try {
        fs.unlinkSync(/* turbopackIgnore: true */ file.fullPath);
        remainingBytes -= file.size;
        deletedCount++;
      } catch {
        // ignore
      }
    }
  }

  return {
    deletedCount,
    remainingBytes: Math.max(0, remainingBytes)
  };
}

async function listAllBlobs() {
  const all = [];
  let cursor;
  for (let page = 0; page < 10; page++) {
    const res = await list({ limit: 500, cursor });
    if (Array.isArray(res.blobs)) {
      all.push(...res.blobs);
    }
    if (!res.hasMore || !res.cursor) break;
    cursor = res.cursor;
  }
  return all;
}

/**
 * Limpa automaticamente o Vercel Blob sempre que o cache expira (> 15 min) ou enche (> 250 MB / erro de cota).
 */
async function pruneVercelBlobStorage(options = {}) {
  pruneLocalTmpCache({ forceAll: Boolean(options.forceAllCache) });

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return { deletedCount: 0, remainingCount: 0, remainingBytes: 0 };
  }

  if (activePrunePromise && !options.forceAllCache) {
    return activePrunePromise;
  }

  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const forceAllCache = Boolean(options.forceAllCache);

  const run = (async () => {
    try {
      const blobs = await listAllBlobs();
      const now = Date.now();

      const toDeleteUrls = new Set();
      const survivors = [];

      for (const b of blobs) {
        const uploadedMs = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
        const ageMs = uploadedMs ? now - uploadedMs : Number.MAX_SAFE_INTEGER;
        const isTemp = isTemporaryCachePathname(b.pathname || '');

        if ((forceAllCache && isTemp) || (isTemp && ageMs > maxAgeMs)) {
          toDeleteUrls.add(b.url);
        } else {
          survivors.push(b);
        }
      }

      let remainingBytes = survivors.reduce((acc, b) => acc + (Number(b.size) || 0), 0);

      if (remainingBytes > maxBytes) {
        // Remove os arquivos mais antigos primeiro até liberar espaço para <= 100 MB
        survivors.sort((a, b) => {
          const ta = a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0;
          const tb = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
          return ta - tb;
        });

        const kept = [];
        for (const b of survivors) {
          if (remainingBytes > TARGET_AFTER_PRUNE_BYTES) {
            toDeleteUrls.add(b.url);
            remainingBytes -= Number(b.size) || 0;
          } else {
            kept.push(b);
          }
        }
        survivors.length = 0;
        survivors.push(...kept);
      }

      const urls = Array.from(toDeleteUrls);
      for (let i = 0; i < urls.length; i += 100) {
        const batch = urls.slice(i, i + 100);
        await del(batch).catch(() => {});
      }

      lastPruneCheckAt = Date.now();
      writesSinceLastPrune = 0;
      return {
        deletedCount: urls.length,
        remainingCount: survivors.length,
        remainingBytes: Math.max(0, remainingBytes)
      };
    } catch (err) {
      console.warn('Aviso ao limpar cache do Vercel Blob:', err?.message || err);
      return { deletedCount: 0, remainingCount: 0, remainingBytes: 0 };
    } finally {
      activePrunePromise = null;
    }
  })();

  activePrunePromise = run;
  return run;
}

/**
 * Faz upload seguro no Vercel Blob:
 * - Verifica e limpa preventivamente antes de encher;
 * - Se a cota de 1 GB encher a qualquer momento, esvazia todo o cache automaticamente e refaz o upload na mesma hora.
 */
async function safePutBlob(pathname, bodyOrFactory, putOptions = {}) {
  pruneLocalTmpCache();
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;

  const isVideoBlob = pathname.endsWith('.mp4') || pathname.endsWith('.webm');
  if (isVideoBlob) {
    writesSinceLastPrune++;
  }

  if (
    writesSinceLastPrune >= MAX_WRITES_BEFORE_CHECK ||
    Date.now() - lastPruneCheckAt > PRUNE_CHECK_INTERVAL_MS
  ) {
    await pruneVercelBlobStorage();
  }

  const getBody = async () =>
    typeof bodyOrFactory === 'function' ? await bodyOrFactory() : bodyOrFactory;

  try {
    const body = await getBody();
    if (!body) return null;
    return await put(pathname, body, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      ...putOptions
    });
  } catch (err) {
    const msg = String(err?.message || '');
    const isQuota =
      msg.toLowerCase().includes('quota') ||
      msg.toLowerCase().includes('maximum') ||
      msg.toLowerCase().includes('storage') ||
      msg.includes('413') ||
      msg.includes('507');

    if (isQuota) {
      // Cache encheu! Faz limpeza completa automática na hora e tenta o upload novamente
      await pruneVercelBlobStorage({ forceAllCache: true });
      if (
        typeof bodyOrFactory === 'function' ||
        Buffer.isBuffer(bodyOrFactory) ||
        typeof bodyOrFactory === 'string'
      ) {
        try {
          const retryBody = await getBody();
          if (!retryBody) return null;
          return await put(pathname, retryBody, {
            access: 'public',
            addRandomSuffix: false,
            allowOverwrite: true,
            ...putOptions
          });
        } catch (retryErr) {
          console.warn('Fallback sem Vercel Blob após limpeza automática:', retryErr?.message || retryErr);
          return null;
        }
      }
    }

    console.warn('Fallback sem Vercel Blob:', msg);
    return null;
  }
}

module.exports = {
  pruneLocalTmpCache,
  pruneVercelBlobStorage,
  safePutBlob
};
