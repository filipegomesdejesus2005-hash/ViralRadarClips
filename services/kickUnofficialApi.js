const { HttpError, TtlCache, fetchJsonWithRetry } = require('./httpClient');

/**
 * Camada isolada para os endpoints internos/não oficiais da Kick (https://kick.com/api/v2).
 *
 * Resultados da validação com requisições reais:
 * - GET /api/v2/channels/followed -> 401 Unauthenticated (exige cookie de sessão web; não aceita OAuth). NÃO utilizado.
 * - GET /api/v2/channels/{username}/following -> 404 Channel not found. NÃO utilizado.
 * - GET /api/v2/channels/{username}/clips -> 200 OK (suporta sort=view|date, time=day|week|month|all, cursor).
 * - GET /api/v2/clips -> 200 OK (suporta sort=view|date, time=day|week|month|all, cursor).
 * - GET /api/v2/clips/{clip_id} -> 200 OK (detalhes do clipe + clip_url/video_url).
 * - GET /api/v2/channels/{username} -> 200 OK (metadados públicos e livestream quando OAuth oficial não estiver ativo).
 *
 * Isolado neste módulo para substituição direta quando a Kick lançar endpoints oficiais de clipes na API v1/v2.
 */

const KICK_V2_BASE = 'https://kick.com/api/v2';
const KICK_WEB_V1_BASE = 'https://web.kick.com/api/v1';

const KICK_CHANNEL_CLIPS_TTL_MS = 7 * 60 * 1000; // 7 minutos (faixa recomendada de 5 a 10 min)
const KICK_CHANNEL_META_TTL_MS = 7 * 60 * 1000; // 7 minutos
const KICK_GENERAL_CLIPS_TTL_MS = 5 * 60 * 1000; // 5 minutos

const KICK_BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: 'https://kick.com/',
  Origin: 'https://kick.com'
};

function mapDaysToKickTime(days) {
  if (days <= 1) return 'day';
  if (days <= 7) return 'week';
  if (days <= 30) return 'month';
  return 'all';
}

function serializeCursor(cursor) {
  if (cursor === null || cursor === undefined || cursor === '') return '';
  return typeof cursor === 'string' ? cursor : JSON.stringify(cursor);
}

function extractClipsPayload(payload) {
  if (payload && !Array.isArray(payload.data) && Array.isArray(payload.data?.clips)) {
    const clips = payload.data.clips;
    const rawCursor =
      payload.data.cursor ?? payload.data.nextCursor ?? payload.data.next_cursor ?? null;
    return {
      authoritativeV1: true,
      clips,
      nextCursor: clips.length > 0 ? serializeCursor(rawCursor) || null : null
    };
  }
  if (Array.isArray(payload?.clips)) {
    const clips = payload.clips;
    const rawCursor = payload.nextCursor ?? payload.next_cursor ?? payload.cursor ?? null;
    return {
      authoritativeV1: false,
      clips,
      nextCursor: clips.length > 0 ? serializeCursor(rawCursor) || null : null
    };
  }
  return { authoritativeV1: false, clips: [], nextCursor: null };
}

function computeAccurateViewsPerHour(viewCount, createdAtMs, nowMs = Date.now()) {
  const views = Math.max(0, Number(viewCount) || 0);
  if (views === 0) return 0;
  const elapsedHours = Number.isNaN(createdAtMs)
    ? 1
    : Math.max(0, (nowMs - createdAtMs) / (1000 * 60 * 60));
  // Piso mínimo de 1h para impedir inflação artificial de 10x em clipes recém-criados (< 60 min)
  const effectiveHours = Math.max(elapsedHours, 1);
  const rawVph = views / effectiveHours;
  return rawVph >= 10 ? Math.round(rawVph) : Math.round(rawVph * 10) / 10;
}

function normalizeKickClip(clip, fallbackChannel = {}) {
  const now = Date.now();
  const createdAtMs = clip?.created_at ? new Date(clip.created_at).getTime() : NaN;

  const viewCount = Number(clip?.views_count ?? clip?.view_count ?? clip?.views ?? 0);
  const likesCount = Number(clip?.likes_count ?? clip?.likes ?? 0);
  const channelSlug = clip?.channel?.slug || fallbackChannel.slug || '';
  const channelName = clip?.channel?.username || fallbackChannel.name || channelSlug;
  const channelAvatar = clip?.channel?.profile_picture || fallbackChannel.profile_picture || '';
  const thumbUrl = clip?.thumbnail_url || '';
  let resolvedVideoUrl = clip?.playback_url || clip?.clip_url || clip?.video_url || '';
  if (!resolvedVideoUrl && thumbUrl.includes('clips.kick.com/clips/') && thumbUrl.includes('/thumbnail.')) {
    resolvedVideoUrl = thumbUrl.replace(/\/thumbnail\.[a-z0-9]+(\?.*)?$/i, '/master.m3u8');
  }

  return {
    id: clip.id,
    platform: 'kick',
    title: clip.title || 'Clipe sem título',
    url: channelSlug
      ? `https://kick.com/${channelSlug}/clips/${clip.id}`
      : `https://kick.com/clips/${clip.id}`,
    channel_url: channelSlug ? `https://kick.com/${channelSlug}` : 'https://kick.com',
    video_url: resolvedVideoUrl,
    broadcaster_name: channelName,
    broadcaster_slug: channelSlug,
    broadcaster_avatar: channelAvatar,
    creator_id: clip?.creator?.id != null ? String(clip.creator.id) : null,
    creator_slug: clip?.creator?.slug ? String(clip.creator.slug) : '',
    creator_name: clip?.creator?.username || 'Anônimo',
    view_count: viewCount,
    likes_count: likesCount,
    thumbnail_url: clip.thumbnail_url || '',
    duration: Number(clip.duration) || 0,
    vod_offset:
      clip?.video?.offset != null
        ? Number(clip.video.offset)
        : clip?.video_offset != null
          ? Number(clip.video_offset)
          : clip?.vod_offset != null
            ? Number(clip.vod_offset)
            : null,
    created_at: clip.created_at || null,
    category: clip.category
      ? {
          id: clip.category.id || null,
          name: clip.category.name || '',
          slug: clip.category.slug || ''
        }
      : null,
    views_per_hour: computeAccurateViewsPerHour(viewCount, createdAtMs, now)
  };
}

function sortClipsList(clips, sortBy) {
  const copy = [...clips];
  if (sortBy === 'date') {
    copy.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  } else if (sortBy === 'views') {
    copy.sort((a, b) => {
      if (b.view_count !== a.view_count) return b.view_count - a.view_count;
      return b.likes_count - a.likes_count;
    });
  } else {
    copy.sort((a, b) => {
      const vphDiff = (b.views_per_hour || 0) - (a.views_per_hour || 0);
      if (vphDiff !== 0) return vphDiff;
      if ((b.view_count || 0) !== (a.view_count || 0)) return (b.view_count || 0) - (a.view_count || 0);
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }
  return copy;
}

class KickUnofficialApi {
  /**
   * @param {{
   *   fetchImpl?: typeof fetch,
   *   maxConcurrency?: number,
   *   requestDelayMs?: number,
   *   maxRetries?: number,
   *   retryBaseDelayMs?: number,
   *   clipsCacheTtlMs?: number
   * }} [options]
   */
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl;
    this.cache = new TtlCache({ maxEntries: 1000 });
    this.maxConcurrency = Math.max(1, Number(options.maxConcurrency) || 2);
    this.requestDelayMs =
      options.requestDelayMs !== undefined
        ? Math.max(0, Number(options.requestDelayMs))
        : options.fetchImpl
          ? 0
          : 600; // 600ms entre chamadas reais à Kick em produção (entre 500ms e 1000ms)
    this.maxRetries = options.maxRetries !== undefined ? Math.max(0, Number(options.maxRetries)) : 2;
    this.retryBaseDelayMs =
      options.retryBaseDelayMs !== undefined
        ? Math.max(5, Number(options.retryBaseDelayMs))
        : options.fetchImpl
          ? 30
          : 800;
    this.clipsCacheTtlMs =
      options.clipsCacheTtlMs !== undefined
        ? Math.max(1, Number(options.clipsCacheTtlMs))
        : KICK_CHANNEL_CLIPS_TTL_MS;

    this._activeRequests = 0;
    this._queue = [];
    this._nextAllowedAt = 0;
  }

  /**
   * Fila com concorrência limitada (padrão: máx 2 simultâneas) e intervalo mínimo (padrão: 600ms)
   * entre requisições HTTP enviadas à Kick. Hits de cache não entram na fila.
   */
  _scheduleRequest(taskFn) {
    return new Promise((resolve, reject) => {
      this._queue.push({ taskFn, resolve, reject });
      this._drainQueue();
    });
  }

  _drainQueue() {
    while (this._activeRequests < this.maxConcurrency && this._queue.length > 0) {
      const item = this._queue.shift();
      this._activeRequests += 1;

      const now = Date.now();
      const scheduledStart = Math.max(now, this._nextAllowedAt);
      const waitMs = scheduledStart - now;
      if (this.requestDelayMs > 0) {
        this._nextAllowedAt = scheduledStart + this.requestDelayMs;
      }

      const execute = async () => {
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        try {
          const result = await item.taskFn();
          item.resolve(result);
        } catch (err) {
          item.reject(err);
        } finally {
          this._activeRequests -= 1;
          this._drainQueue();
        }
      };

      execute();
    }
  }

  async _fetchWithCacheAndStaleFallback(url, cacheKey, ttlMs, extraHeaders = {}) {
    const run = () =>
      this._scheduleRequest(() =>
        fetchJsonWithRetry(
          url,
          {
            method: 'GET',
            headers: {
              ...KICK_BROWSER_HEADERS,
              ...extraHeaders
            }
          },
          {
            fetchImpl: this.fetchImpl,
            maxRetries: this.maxRetries,
            baseDelayMs: this.retryBaseDelayMs
          }
        )
      );

    if (!cacheKey) {
      return run();
    }

    try {
      return await this.cache.getOrCompute(cacheKey, ttlMs, run);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 429 || err.status >= 500)) {
        const stale = this.cache.getStale(cacheKey);
        if (stale !== undefined) {
          return stale;
        }
      }
      throw err;
    }
  }

  async v2Get(pathWithQuery, cacheKey = null, ttlMs = KICK_CHANNEL_META_TTL_MS) {
    return this._fetchWithCacheAndStaleFallback(
      `${KICK_V2_BASE}${pathWithQuery}`,
      cacheKey,
      ttlMs
    );
  }

  async webV1Get(pathWithQuery, cacheKey = null, ttlMs = this.clipsCacheTtlMs) {
    return this._fetchWithCacheAndStaleFallback(
      `${KICK_WEB_V1_BASE}${pathWithQuery}`,
      cacheKey,
      ttlMs
    );
  }

  _buildChannelClipsCacheKey(slug, days, sortBy, serializedCursor) {
    const kickTime = mapDaysToKickTime(days);
    const sortBucket = sortBy === 'date' ? 'date' : sortBy === 'views' ? 'views' : 'velocity';
    return `ch-clips-norm:${slug}:${kickTime}:${sortBucket}:${serializedCursor || 'first'}`;
  }

  hasFreshChannelClipsCache(username, { days = 7, sortBy = 'velocity', cursor = null } = {}) {
    const slug = String(username || '').trim().toLowerCase();
    if (!slug) return false;
    const key = this._buildChannelClipsCacheKey(slug, days, sortBy, serializeCursor(cursor));
    return this.cache.get(key) !== undefined;
  }

  /**
   * Colhe em < 1ms (0 chamadas HTTP) todos os clipes da Kick já presentes no cache em memória,
   * permitindo encontrar clipes criados pelo usuário instantaneamente antes de varrer canais frios.
   */
  harvestCachedClips() {
    const now = Date.now();
    const byId = new Map();
    const store = this.cache?.staleStore;
    if (!store || typeof store.entries !== 'function') return [];

    for (const [key, entry] of store.entries()) {
      if (!entry || now > entry.expiresAt || !entry.value) continue;
      if (key.startsWith('norm-clip:')) {
        const clip = entry.value;
        if (clip?.id && !byId.has(clip.id)) {
          byId.set(clip.id, clip);
        }
      } else if (key.startsWith('ch-clips-norm:') || key.startsWith('general-clips-norm:')) {
        const list = entry.value?.clips;
        if (Array.isArray(list)) {
          for (const clip of list) {
            if (clip?.id && !byId.has(clip.id)) {
              byId.set(clip.id, clip);
            }
          }
        }
      }
    }

    return Array.from(byId.values());
  }

  /**
   * Metadados públicos de canal (v2). Retorna null em 404 e usa fallback em cache se houver 429.
   */
  async getPublicChannel(username) {
    const slug = String(username || '').trim().toLowerCase();
    if (!slug) return null;
    const normCacheKey = `norm-channel:${slug}`;
    const immutableIdKey = `kick-immutable-ch:${slug}`;

    const cachedNorm = this.cache.get(normCacheKey);
    if (cachedNorm !== undefined) return cachedNorm;

    try {
      const data = await this.v2Get(
        `/channels/${encodeURIComponent(slug)}`,
        `v2:channel:${slug}`,
        KICK_CHANNEL_META_TTL_MS
      );
      if (!data || !data.slug) return null;

      const livestream = data.livestream;
      const isLive = Boolean(livestream?.is_live);
      const categoryName = livestream?.categories?.[0]?.name || data.recent_categories?.[0]?.name || '';
      const thumbUrl = typeof livestream?.thumbnail === 'string'
        ? livestream.thumbnail
        : (livestream?.thumbnail?.url || data.banner_image?.url || '');

      const normalizedChannel = {
        id: data.id,
        broadcaster_user_id: data.user_id || null,
        slug: data.slug,
        name: data.user?.username || data.slug,
        profile_picture: data.user?.profile_pic || '',
        stream: {
          platform: 'kick',
          id: `kick-v2-${data.id || data.slug}`,
          broadcaster_user_id: data.user_id || null,
          slug: data.slug,
          streamer_name: data.user?.username || data.slug,
          profile_picture: data.user?.profile_pic || '',
          thumbnail_url: thumbUrl,
          title: livestream?.session_title || (isLive ? 'Transmissão ao vivo' : 'Offline'),
          category: categoryName,
          viewer_count: isLive ? Number(livestream?.viewer_count || 0) : 0,
          is_live: isLive,
          started_at: isLive ? (livestream?.start_time || livestream?.created_at || null) : null,
          stream_url: `https://kick.com/${data.slug}`,
          profile_url: `https://kick.com/${data.slug}`
        }
      };
      this.cache.set(normCacheKey, normalizedChannel, KICK_CHANNEL_META_TTL_MS);
      this.cache.set(
        immutableIdKey,
        {
          id: normalizedChannel.id,
          broadcaster_user_id: normalizedChannel.broadcaster_user_id,
          slug: normalizedChannel.slug,
          name: normalizedChannel.name,
          profile_picture: normalizedChannel.profile_picture
        },
        2 * 60 * 60 * 1000
      );
      return normalizedChannel;
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) {
        return null;
      }
      if (err instanceof HttpError && (err.status === 429 || err.status >= 500)) {
        const staleChannel = this.cache.getStale(normCacheKey);
        if (staleChannel) return staleChannel;
      }
      throw err;
    }
  }

  /**
   * Busca clipes de um canal via web.kick.com/api/v1/channels/{channel_id}/clips
   * (com fallback legado para kick.com/api/v2/channels/{slug}/clips), cache por canal de 7 minutos
   * e degradação graciosa em HTTP 429 (retorna cache anterior se existir ou isola a falha do canal).
   */
  async getChannelClips(
    username,
    {
      days = 7,
      sortBy = 'velocity',
      cursor = null,
      singlePage = false,
      isolateRateLimit = false
    } = {}
  ) {
    const slug = String(username || '').trim().toLowerCase();
    if (!slug) return null;

    const kickTime = mapDaysToKickTime(days);
    const serializedCursor = serializeCursor(cursor);
    const resultCacheKey = this._buildChannelClipsCacheKey(slug, days, sortBy, serializedCursor);

    const freshCached = this.cache.get(resultCacheKey);
    if (freshCached !== undefined) {
      return freshCached;
    }

    let channelInfo = null;
    try {
      return await this.cache.getOrCompute(resultCacheKey, this.clipsCacheTtlMs, async () => {
        channelInfo =
          this.cache.get(`norm-channel:${slug}`) ||
          this.cache.get(`kick-immutable-ch:${slug}`) ||
          (await this.getPublicChannel(slug));
        if (!channelInfo) return null;

        const fetchPage = async (sortMode) => {
          if (channelInfo.id != null) {
            const v1Params = new URLSearchParams({
              sort: sortMode === 'date' ? 'date' : 'views',
              time: kickTime
            });
            if (serializedCursor) v1Params.set('cursor', serializedCursor);
            const v1Query = v1Params.toString();
            try {
              const v1Payload = await this.webV1Get(
                `/channels/${encodeURIComponent(channelInfo.id)}/clips?${v1Query}`,
                `v1:ch-clips:${channelInfo.id}:${v1Query}`,
                this.clipsCacheTtlMs
              );
              const parsedV1 = extractClipsPayload(v1Payload);
              if (parsedV1.authoritativeV1) {
                return parsedV1;
              }
            } catch (v1Err) {
              // Se a API v1 já retornou 429 após os retries com Retry-After/backoff, não martela o endpoint v2
              if (v1Err instanceof HttpError && v1Err.status === 429) {
                throw v1Err;
              }
              // demais erros (ex.: 404 em mocks legados) seguem para o fallback v2
            }
          }

          const v2Params = new URLSearchParams({
            sort: sortMode === 'date' ? 'date' : 'view',
            time: kickTime
          });
          if (serializedCursor) v2Params.set('cursor', serializedCursor);
          const v2Query = v2Params.toString();
          const v2Payload = await this.v2Get(
            `/channels/${encodeURIComponent(channelInfo.slug)}/clips?${v2Query}`,
            `v2:ch-clips:${channelInfo.slug}:${v2Query}`,
            this.clipsCacheTtlMs
          );
          return extractClipsPayload(v2Payload);
        };

        // 1 única chamada por página/canal (a ordenação por velocity/views_per_hour é calculada localmente)
        const primarySort = sortBy === 'date' ? 'date' : 'views';
        const resPage = await fetchPage(primarySort);
        const clipMap = new Map();
        const nextCursor = resPage?.nextCursor || null;

        for (const rawClip of resPage?.clips || []) {
          if (rawClip?.id && !clipMap.has(rawClip.id)) {
            const normalized = normalizeKickClip(rawClip, channelInfo);
            clipMap.set(rawClip.id, normalized);
            if (normalized.video_url) {
              this.cache.set(`norm-clip:${normalized.id}`, normalized, 15 * 60 * 1000);
            }
          }
        }

        const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
        const filtered = Array.from(clipMap.values()).filter((clip) => {
          if (!clip.created_at || days >= 30) return true;
          const ts = new Date(clip.created_at).getTime();
          return Number.isNaN(ts) || ts >= cutoffMs;
        });

        return {
          streamer: {
            display_name: channelInfo.name,
            slug: channelInfo.slug,
            profile_image_url: channelInfo.profile_picture
          },
          clips: sortClipsList(filtered, sortBy),
          nextCursor
        };
      });
    } catch (err) {
      if (err instanceof HttpError && (err.status === 429 || err.status >= 500)) {
        const staleResult = this.cache.getStale(resultCacheKey);
        if (staleResult !== undefined) {
          return staleResult;
        }
        if (isolateRateLimit || err.status === 429) {
          const fallbackInfo = channelInfo || this.cache.getStale(`norm-channel:${slug}`);
          return {
            streamer: {
              display_name: fallbackInfo?.name || slug,
              slug: fallbackInfo?.slug || slug,
              profile_image_url: fallbackInfo?.profile_picture || ''
            },
            clips: [],
            nextCursor: null,
            rateLimited: true
          };
        }
      }
      throw err;
    }
  }

  /**
   * Busca clipes gerais em alta via web.kick.com/api/v1/clips (com fallback v2).
   */
  async getGeneralClips({ days = 7, sortBy = 'velocity', cursor = null } = {}) {
    const kickTime = mapDaysToKickTime(days);
    const serializedCursor = serializeCursor(cursor);
    const resultCacheKey = `general-clips-norm:${kickTime}:${sortBy}:${serializedCursor || 'first'}`;

    const fresh = this.cache.get(resultCacheKey);
    if (fresh !== undefined) return fresh;

    try {
      return await this.cache.getOrCompute(resultCacheKey, KICK_GENERAL_CLIPS_TTL_MS, async () => {
        let parsed = null;
        const v1Params = new URLSearchParams({
          sort: sortBy === 'date' ? 'date' : 'views',
          time: kickTime
        });
        if (serializedCursor) v1Params.set('cursor', serializedCursor);
        const v1Query = v1Params.toString();

        try {
          const v1Payload = await this.webV1Get(
            `/clips?${v1Query}`,
            `v1:clips:${v1Query}`,
            KICK_GENERAL_CLIPS_TTL_MS
          );
          const candidate = extractClipsPayload(v1Payload);
          if (candidate.authoritativeV1) {
            parsed = candidate;
          }
        } catch (v1Err) {
          if (v1Err instanceof HttpError && v1Err.status === 429) {
            throw v1Err;
          }
        }

        if (!parsed) {
          const v2Params = new URLSearchParams({
            sort: sortBy === 'date' ? 'date' : 'view',
            time: kickTime
          });
          if (serializedCursor) v2Params.set('cursor', serializedCursor);
          const v2Query = v2Params.toString();
          const v2Payload = await this.v2Get(
            `/clips?${v2Query}`,
            `v2:clips:${v2Query}`,
            KICK_GENERAL_CLIPS_TTL_MS
          );
          parsed = extractClipsPayload(v2Payload);
        }

        const seen = new Set();
        const clips = [];
        for (const rawClip of parsed.clips || []) {
          if (rawClip?.id && !seen.has(rawClip.id)) {
            seen.add(rawClip.id);
            const normalized = normalizeKickClip(rawClip);
            clips.push(normalized);
            if (normalized.video_url) {
              this.cache.set(`norm-clip:${normalized.id}`, normalized, 15 * 60 * 1000);
            }
          }
        }

        return {
          clips: sortClipsList(clips, sortBy),
          nextCursor: parsed.nextCursor || ''
        };
      });
    } catch (err) {
      if (err instanceof HttpError && (err.status === 429 || err.status >= 500)) {
        const stale = this.cache.getStale(resultCacheKey);
        if (stale !== undefined) return stale;
        if (err.status === 429) {
          return { clips: [], nextCursor: '', rateLimited: true };
        }
      }
      throw err;
    }
  }

  /**
   * Busca detalhes de um clipe via cache aquecido ou web.kick.com/api/v1/clips/{clip_id} (com fallback v2).
   */
  async getClipDetail(clipId) {
    if (!clipId) return null;

    const warmCached = this.cache.get(`norm-clip:${clipId}`);
    if (warmCached?.id && warmCached?.video_url) {
      return warmCached;
    }

    try {
      const v1Payload = await this.webV1Get(
        `/clips/${encodeURIComponent(clipId)}`,
        `v1:clip:${clipId}`,
        60000
      );
      const rawV1 =
        v1Payload?.data?.clip ||
        (!Array.isArray(v1Payload?.data) && v1Payload?.data?.id ? v1Payload.data : null) ||
        v1Payload?.clip;
      if (rawV1?.id) {
        const normalized = normalizeKickClip(rawV1);
        if (normalized.video_url) {
          this.cache.set(`norm-clip:${normalized.id}`, normalized, 15 * 60 * 1000);
        }
        return normalized;
      }
    } catch (err) {
      if (err instanceof HttpError && err.status === 429) {
        // Em caso de rate-limit/WAF 429 na v1, aguarda brevemente e tenta v1 mais uma vez sem martelar o endpoint v2 legado
        await new Promise((resolve) => setTimeout(resolve, 650));
        const retryPayload = await this.webV1Get(`/clips/${encodeURIComponent(clipId)}`, null, 0);
        const rawRetry =
          retryPayload?.data?.clip ||
          (!Array.isArray(retryPayload?.data) && retryPayload?.data?.id ? retryPayload.data : null) ||
          retryPayload?.clip;
        if (rawRetry?.id) {
          const normalized = normalizeKickClip(rawRetry);
          if (normalized.video_url) {
            this.cache.set(`norm-clip:${normalized.id}`, normalized, 15 * 60 * 1000);
          }
          return normalized;
        }
      }
    }

    try {
      const payload = await this.v2Get(
        `/clips/${encodeURIComponent(clipId)}`,
        `v2:clip:${clipId}`,
        60000
      );
      const rawClip = payload?.clip || payload;
      if (!rawClip?.id) return null;
      return normalizeKickClip(rawClip);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  /**
   * Normaliza o token de sessão web da Kick (aceita Bearer, cookie session_token=... ou valor URL-encoded).
   */
  normalizeWebSessionToken(rawInput) {
    let token = String(rawInput || '').trim();
    if (!token) return '';

    const cookieMatch = /(?:^|;\s*)session_token=([^;\s]+)/i.exec(token);
    if (cookieMatch) {
      token = cookieMatch[1];
    }
    token = token.replace(/^Bearer\s+/i, '').trim();
    try {
      token = decodeURIComponent(token);
    } catch {
      // keep raw if malformed percent-encoding
    }
    return token.replace(/^["']|["']$/g, '').trim();
  }

  /**
   * Extrai canais seguidos de diferentes formatos retornados pela Kick (`v2/channels/followed`,
   * array direto, JSON colado pelo usuário ou lista de slugs/links).
   */
  parseFollowedChannelsPayload(input) {
    if (!input) return [];

    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed) return [];
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          return this.parseFollowedChannelsPayload(JSON.parse(trimmed));
        } catch {
          // fallback para texto livre / linhas
        }
      }
      const tokens = trimmed
        .split(/[\s,;]+/)
        .map((part) => {
          const urlMatch = /kick\.com\/([a-zA-Z0-9_-]+)/i.exec(part);
          return (urlMatch ? urlMatch[1] : part).replace(/^@/, '').toLowerCase();
        })
        .filter((slug) => /^[a-z0-9_-]{2,50}$/.test(slug) && slug !== 'following' && slug !== 'categories');
      return Array.from(new Set(tokens)).map((slug) => ({ slug, name: slug }));
    }

    const list = Array.isArray(input)
      ? input
      : Array.isArray(input.channels)
        ? input.channels
        : Array.isArray(input.data)
          ? input.data
          : [];

    const out = [];
    const seen = new Set();

    for (const item of list) {
      if (!item) continue;
      if (typeof item === 'string') {
        const slug = item.trim().toLowerCase().replace(/^@/, '');
        if (slug && !seen.has(slug)) {
          seen.add(slug);
          out.push({ slug, name: slug });
        }
        continue;
      }

      const rawSlug =
        item.channel_slug ||
        item.slug ||
        item.channel?.slug ||
        item.user_username ||
        item.username ||
        '';
      const slug = String(rawSlug).trim().toLowerCase().replace(/^@/, '');
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);

      const name =
        item.user_username ||
        item.name ||
        item.username ||
        item.user?.username ||
        item.channel?.user?.username ||
        slug;
      const profilePicture =
        item.profile_picture ||
        item.profile_pic ||
        item.avatar ||
        item.user?.profile_pic ||
        item.user?.profile_picture ||
        '';

      out.push({
        slug,
        name,
        profile_picture: profilePicture,
        broadcaster_user_id: item.user_id || item.broadcaster_user_id || null,
        is_live: Boolean(item.is_live),
        viewer_count: item.is_live ? Number(item.viewer_count || 0) : 0
      });
    }

    return out;
  }

  /**
   * Sincroniza automaticamente a lista de canais seguidos na Kick usando o session_token web do usuário.
   * Pagina até 10 páginas usando nextCursor / next_cursor e faz cache curto de 90s.
   */
  async getFollowedChannelsWithWebToken(rawWebToken, { bypassCache = false } = {}) {
    const token = this.normalizeWebSessionToken(rawWebToken);
    if (!token) {
      throw new HttpError(400, 'Token de sessão da Kick vazio.');
    }

    const tokenHash = token.slice(0, 16);
    const cacheKey = `v2:followed-web:${tokenHash}`;

    const fetchAllPages = async () => {
      const collected = [];
      const seen = new Set();
      let cursor = null;

      for (let page = 0; page < 10; page += 1) {
        const qs = cursor ? `?cursor=${encodeURIComponent(String(cursor))}` : '';
        const payload = await this._scheduleRequest(() =>
          fetchJsonWithRetry(
            `${KICK_V2_BASE}/channels/followed${qs}`,
            {
              method: 'GET',
              headers: {
                ...KICK_BROWSER_HEADERS,
                Authorization: `Bearer ${token}`,
                Cookie: `session_token=${encodeURIComponent(token)}`
              }
            },
            { fetchImpl: this.fetchImpl, maxRetries: 1, baseDelayMs: this.retryBaseDelayMs }
          )
        );

        const parsed = this.parseFollowedChannelsPayload(payload);
        for (const ch of parsed) {
          if (!seen.has(ch.slug)) {
            seen.add(ch.slug);
            collected.push(ch);
          }
        }

        const nextCursor = payload?.nextCursor ?? payload?.next_cursor ?? null;
        if (!nextCursor || parsed.length === 0) break;
        cursor = nextCursor;
      }

      return collected;
    };

    if (bypassCache) {
      return fetchAllPages();
    }
    return this.cache.getOrCompute(cacheKey, 90000, fetchAllPages);
  }
}

module.exports = {
  KickUnofficialApi,
  normalizeKickClip,
  sortClipsList,
  mapDaysToKickTime
};
