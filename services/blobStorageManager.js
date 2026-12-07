const { del, list, put } = require('@vercel/blob');

// Mantém o uso total muito abaixo do limite de 1 GB do plano Hobby (alvo: <= 250 MB, TTL: 15 min)
const DEFAULT_MAX_BYTES = 250 * 1024 * 1024; // 250 MB
const TARGET_AFTER_PRUNE_BYTES = 150 * 1024 * 1024; // 150 MB
const DEFAULT_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutos
const PRUNE_CHECK_INTERVAL_MS = 2 * 60 * 1000; // verifica a cada 2 min por instância

let lastPruneCheckAt = 0;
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
 * Limpa blobs temporários expirados ou excedentes para nunca atingir o limite de 1 GB do Vercel Blob Hobby.
 */
async function pruneVercelBlobStorage(options = {}) {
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
        // Ordena do mais antigo para o mais recente e remove até ficar abaixo de TARGET_AFTER_PRUNE_BYTES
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
 * Faz upload seguro para o Vercel Blob com limpeza preventiva automática e retry em caso de cota cheia.
 * `bodyOrFactory` pode ser um Buffer/string/Stream ou uma função `() => Readable | Promise<Readable>` para permitir retry.
 * Retorna o resultado do `put(...)` ou `null` caso o Blob esteja indisponível (permitindo fallback local em /tmp).
 */
async function safePutBlob(pathname, bodyOrFactory, putOptions = {}) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;

  if (Date.now() - lastPruneCheckAt > PRUNE_CHECK_INTERVAL_MS) {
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
      msg.toLowerCase().includes('storage');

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
          console.warn('Fallback sem Vercel Blob após retry de cota:', retryErr?.message || retryErr);
          return null;
        }
      }
    }

    console.warn('Fallback sem Vercel Blob:', msg);
    return null;
  }
}

module.exports = {
  pruneVercelBlobStorage,
  safePutBlob
};
