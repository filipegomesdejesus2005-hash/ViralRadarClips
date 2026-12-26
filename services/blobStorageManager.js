const fs = require('fs');
const os = require('os');
const path = require('path');
const { del, list, put } = require('@vercel/blob');

// Limpeza automática de 5 em 5 minutos (TTL = 5 min), protegendo uploads em andamento (< 3 min)
const DEFAULT_MAX_BYTES = 300 * 1024 * 1024; // 300 MB (muito abaixo de 1 GB do plano Hobby)
const TARGET_AFTER_PRUNE_BYTES = 120 * 1024 * 1024; // 120 MB
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutos
const MIN_INFLIGHT_PROTECT_MS = 3 * 60 * 1000; // protege arquivos com < 3 min contra remoção acidental em uploads rápidos paralelos
const PRUNE_CHECK_INTERVAL_MS = 60 * 1000; // verifica no máx a cada 60s durante uploads
const PERIODIC_SWEEP_INTERVAL_MS = 5 * 60 * 1000; // varredura automática de 5 em 5 minutos
const MAX_WRITES_BEFORE_CHECK = 4;

// Limites proativos para o disco /tmp das Functions serverless (limite Vercel = 512 MB)
const TMP_MAX_BYTES = 240 * 1024 * 1024; // 240 MB
const TMP_TARGET_BYTES = 100 * 1024 * 1024; // 100 MB
const TMP_CACHE_DIRS = [
  path.join(os.tmpdir(), 'radar-kick-clips-cache'),
  path.join(os.tmpdir(), 'viral-radar-social-media')
];

let lastPruneCheckAt = 0;
let writesSinceLastPrune = 0;
let activePrunePromise = null;
let periodicTimerStarted = false;
let blobStoreSuspendedUntil = 0;

function isBlobStorageAvailable() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN) && Date.now() >= blobStoreSuspendedUntil;
}

function markBlobSuspendedIfNeeded(msg) {
  const lower = String(msg || '').toLowerCase();
  if (lower.includes('store has been suspended') || lower.includes('store is suspended')) {
    blobStoreSuspendedUntil = Date.now() + 15 * 60 * 1000; // pausa chamadas ao Blob por 15 min
    return true;
  }
  return false;
}

function isTemporaryCachePathname(pathname) {
  return (
    pathname.startsWith('clips-cache/') ||
    pathname.startsWith('social-staged/') ||
    pathname.startsWith('social-uploads/') ||
    pathname.startsWith('instagram-uploads/') ||
    pathname.startsWith('publish-jobs/')
  );
}

/**
 * Limpa automaticamente os diretórios temporários em /tmp de 5 em 5 minutos ou quando enchem (> 240 MB),
 * preservando arquivos recém-criados (< 3 min) de uploads rápidos simultâneos.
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
          const isProtectedInflight = ageMs < MIN_INFLIGHT_PROTECT_MS;

          if ((forceAll && !isProtectedInflight) || ageMs > maxAgeMs) {
            fs.unlinkSync(/* turbopackIgnore: true */ fullPath);
            deletedCount++;
          } else {
            survivors.push({ fullPath, size: stat.size, mtimeMs: stat.mtimeMs, ageMs });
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
      // Só remove arquivos muito recentes (< 60s) em último caso extremo
      if (file.ageMs < 60 * 1000 && remainingBytes < 420 * 1024 * 1024) continue;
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
 * Limpa automaticamente o Vercel Blob de 5 em 5 minutos ou quando enche (> 300 MB / erro de cota),
 * protegendo uploads ativos (< 3 min) para suportar múltiplos envios rápidos seguidos sem conflito.
 */
async function pruneVercelBlobStorage(options = {}) {
  pruneLocalTmpCache({ forceAll: Boolean(options.forceAllCache) });

  if (!isBlobStorageAvailable()) {
    return { deletedCount: 0, remainingCount: 0, remainingBytes: 0 };
  }

  if (activePrunePromise && !options.forceAllCache) {
    return activePrunePromise;
  }

  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const forceAllCache = Boolean(options.forceAllCache);
  const purgeEverything = Boolean(options.purgeEverything);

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
        const isActiveUpload =
          (b.pathname?.startsWith('social-staged/') ||
            b.pathname?.startsWith('social-uploads/') ||
            b.pathname?.startsWith('instagram-uploads/')) &&
          ageMs < MIN_INFLIGHT_PROTECT_MS;

        if (
          (purgeEverything && isTemp) ||
          (forceAllCache && isTemp && !isActiveUpload) ||
          (isTemp && ageMs > maxAgeMs)
        ) {
          toDeleteUrls.add(b.url);
        } else {
          survivors.push({ ...b, ageMs });
        }
      }

      let remainingBytes = survivors.reduce((acc, b) => acc + (Number(b.size) || 0), 0);

      if (remainingBytes > maxBytes) {
        // Prioriza apagar clips-cache antes de social-staged ativos, do mais antigo ao mais novo
        survivors.sort((a, b) => {
          const aIsClipCache = a.pathname?.startsWith('clips-cache/') ? 0 : 1;
          const bIsClipCache = b.pathname?.startsWith('clips-cache/') ? 0 : 1;
          if (aIsClipCache !== bIsClipCache) return aIsClipCache - bIsClipCache;
          const ta = a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0;
          const tb = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
          return ta - tb;
        });

        const kept = [];
        for (const b of survivors) {
          const isFreshUpload =
            !b.pathname?.startsWith('clips-cache/') && b.ageMs < 90 * 1000;
          if (remainingBytes > TARGET_AFTER_PRUNE_BYTES && !isFreshUpload) {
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
      const msg = err?.message || err;
      if (!markBlobSuspendedIfNeeded(msg)) {
        console.warn('Aviso ao limpar cache do Vercel Blob:', msg);
      }
      return { deletedCount: 0, remainingCount: 0, remainingBytes: 0 };
    } finally {
      activePrunePromise = null;
    }
  })();

  activePrunePromise = run;
  return run;
}

/**
 * Inicia timer em background de 5 em 5 minutos (para servidor Node contínuo)
 * e também expõe trigger assíncrono não-bloqueante para ambientes Serverless.
 */
function ensurePeriodicFiveMinuteCleanup() {
  if (!periodicTimerStarted) {
    periodicTimerStarted = true;
    const timer = setInterval(() => {
      pruneVercelBlobStorage().catch(() => {});
    }, PERIODIC_SWEEP_INTERVAL_MS);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  if (Date.now() - lastPruneCheckAt >= PERIODIC_SWEEP_INTERVAL_MS) {
    const promise = pruneVercelBlobStorage().catch(() => {});
    try {
      const { waitUntil } = require('@vercel/functions');
      if (typeof waitUntil === 'function') {
        waitUntil(promise);
      }
    } catch {
      // fora da Vercel
    }
  }
}

async function safePutBlob(pathname, bodyOrFactory, putOptions = {}) {
  pruneLocalTmpCache();
  if (!isBlobStorageAvailable()) return null;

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
    if (markBlobSuspendedIfNeeded(msg)) {
      return null;
    }
    const isQuota =
      msg.toLowerCase().includes('quota') ||
      msg.toLowerCase().includes('maximum') ||
      msg.toLowerCase().includes('storage') ||
      msg.includes('413') ||
      msg.includes('507');

    if (isQuota) {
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

ensurePeriodicFiveMinuteCleanup();

module.exports = {
  PERIODIC_SWEEP_INTERVAL_MS,
  ensurePeriodicFiveMinuteCleanup,
  isBlobStorageAvailable,
  pruneLocalTmpCache,
  pruneVercelBlobStorage,
  safePutBlob
};
