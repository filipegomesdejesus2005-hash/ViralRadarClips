class HttpError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {{ url?: string, retryAfter?: number | null, body?: string }} [details]
   */
  constructor(message, status, details = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = details.url || '';
    this.retryAfter = details.retryAfter ?? null;
    this.body = details.body || '';
  }
}

class TtlCache {
  /**
   * @param {{ maxEntries?: number, staleMultiplier?: number }} [options]
   */
  constructor(options = {}) {
    this.maxEntries = options.maxEntries || 500;
    this.staleMultiplier = options.staleMultiplier || 6;
    this.store = new Map();
    this.staleStore = new Map();
    this.inFlight = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  /**
   * Retorna o último valor válido conhecido mesmo após expirar o TTL primário,
   * permitindo fallback resiliente quando a API remota responder HTTP 429 / 5xx.
   */
  getStale(key) {
    const fresh = this.get(key);
    if (fresh !== undefined) return fresh;
    const stale = this.staleStore.get(key);
    if (!stale) return undefined;
    if (Date.now() > stale.expiresAt) {
      this.staleStore.delete(key);
      return undefined;
    }
    return stale.value;
  }

  set(key, value, ttlMs) {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    if (this.staleStore.size >= this.maxEntries && !this.staleStore.has(key)) {
      const oldestStaleKey = this.staleStore.keys().next().value;
      if (oldestStaleKey !== undefined) this.staleStore.delete(oldestStaleKey);
    }
    const now = Date.now();
    this.store.set(key, {
      value,
      expiresAt: now + ttlMs
    });
    const staleTtlMs = Math.max(ttlMs * this.staleMultiplier, 30 * 60 * 1000);
    this.staleStore.set(key, {
      value,
      expiresAt: now + staleTtlMs
    });
  }

  delete(key) {
    this.store.delete(key);
    this.staleStore.delete(key);
  }

  clear() {
    this.store.clear();
    this.staleStore.clear();
    this.inFlight.clear();
  }

  /**
   * Returns cached value or deduplicates concurrent computations for the same key.
   * @template T
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<T>} producer
   * @returns {Promise<T>}
   */
  async getOrCompute(key, ttlMs, producer) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    if (this.inFlight.has(key)) {
      return this.inFlight.get(key);
    }

    const promise = Promise.resolve()
      .then(producer)
      .then((result) => {
        if (result !== undefined) {
          this.set(key, result, ttlMs);
        }
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }
}

function parseRetryAfterMs(headerValue) {
  if (headerValue === null || headerValue === undefined || headerValue === '') return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 15000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), 15000);
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Performs a fetch expecting JSON, handling timeouts, 429 rate limits, and 5xx retries.
 * Does NOT retry 401, 403, or 404.
 */
async function fetchJsonWithRetry(url, options = {}, config = {}) {
  const fetchFn = config.fetchImpl || fetch;
  const maxRetries = config.maxRetries ?? 2;
  const timeoutMs = config.timeoutMs ?? 12000;
  const baseDelayMs = config.baseDelayMs ?? 400;

  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchFn(url, {
        ...options,
        signal: options.signal || AbortSignal.timeout(timeoutMs)
      });

      if (response.ok) {
        const text = await response.text();
        if (!text) return null;
        return JSON.parse(text);
      }

      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      const errorText = await response.text().catch(() => '');

      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        const backoffMs = retryAfterMs ?? baseDelayMs * Math.pow(2, attempt);
        await sleep(backoffMs);
        continue;
      }

      throw new HttpError(
        `HTTP ${response.status} em ${url}`,
        response.status,
        { url, retryAfter: retryAfterMs, body: errorText.slice(0, 500) }
      );
    } catch (err) {
      if (err instanceof HttpError) {
        throw err;
      }
      lastError = err;
      if (attempt < maxRetries) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
    }
  }

  throw lastError || new Error(`Falha de rede ao consultar ${url}`);
}

module.exports = {
  HttpError,
  TtlCache,
  fetchJsonWithRetry,
  parseRetryAfterMs
};
