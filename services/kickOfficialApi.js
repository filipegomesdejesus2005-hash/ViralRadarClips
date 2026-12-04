const crypto = require('crypto');
const { HttpError, TtlCache, fetchJsonWithRetry } = require('./httpClient');

const KICK_AUTH_BASE = 'https://id.kick.com';
const KICK_PUBLIC_API_BASE = 'https://api.kick.com';

class KickOfficialApi {
  /**
   * @param {{
   *   clientId?: string,
   *   clientSecret?: string,
   *   redirectUri?: string,
   *   scopes?: string,
   *   fetchImpl?: typeof fetch
   * }} [options]
   */
  constructor(options = {}) {
    this.clientId = options.clientId ?? process.env.KICK_CLIENT_ID ?? '';
    this.clientSecret = options.clientSecret ?? process.env.KICK_CLIENT_SECRET ?? '';
    this.redirectUri = options.redirectUri
      ?? process.env.KICK_REDIRECT_URI
      ?? 'http://localhost:3000/auth/kick/callback';
    this.scopes = options.scopes ?? 'user:read channel:read';
    this.fetchImpl = options.fetchImpl;

    this.cache = new TtlCache({ maxEntries: 300 });
    this.inFlightRefreshes = new Map();
    this.appToken = null;
    this.appTokenExpiresAt = 0;
  }

  isConfigured() {
    return Boolean(this.clientId && this.clientSecret);
  }

  generatePkcePair() {
    const codeVerifier = crypto.randomBytes(48).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    return { codeVerifier, codeChallenge };
  }

  buildAuthorizeUrl({ state, codeChallenge, redirectUri }) {
    if (!this.isConfigured()) {
      throw new Error('KICK_CLIENT_ID e KICK_CLIENT_SECRET não configurados no ambiente.');
    }

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: redirectUri || this.redirectUri,
      scope: this.scopes,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    return `${KICK_AUTH_BASE}/oauth/authorize?${params.toString()}`;
  }

  async postTokenForm(paramsObj) {
    if (!this.isConfigured()) {
      throw new Error('KICK_CLIENT_ID e KICK_CLIENT_SECRET não configurados no ambiente.');
    }

    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      ...paramsObj
    });

    return fetchJsonWithRetry(
      `${KICK_AUTH_BASE}/oauth/token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json'
        },
        body: body.toString()
      },
      { fetchImpl: this.fetchImpl, maxRetries: 1 }
    );
  }

  async exchangeCodeForTokens({ code, codeVerifier, redirectUri }) {
    return this.postTokenForm({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri || this.redirectUri,
      code_verifier: codeVerifier
    });
  }

  async refreshAccessToken(refreshToken) {
    return this.postTokenForm({
      grant_type: 'refresh_token',
      refresh_token: refreshToken
    });
  }

  async revokeToken(token, tokenTypeHint = 'access_token') {
    if (!token) return;
    const params = new URLSearchParams({
      token,
      token_type_hint: tokenTypeHint
    });
    const fetchFn = this.fetchImpl || fetch;
    await fetchFn(`${KICK_AUTH_BASE}/oauth/revoke?${params.toString()}`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000)
    }).catch(() => {});
  }

  async getAppAccessToken() {
    if (!this.isConfigured()) return null;
    if (this.appToken && Date.now() < this.appTokenExpiresAt) {
      return this.appToken;
    }

    const data = await this.postTokenForm({
      grant_type: 'client_credentials'
    });

    if (!data?.access_token) {
      throw new Error('Não foi possível obter App Access Token da Kick.');
    }

    this.appToken = data.access_token;
    const expiresInSec = Number(data.expires_in) || 3600;
    this.appTokenExpiresAt = Date.now() + Math.max(expiresInSec - 120, 60) * 1000;
    return this.appToken;
  }

  async refreshSession(sid, sessionStore) {
    if (this.inFlightRefreshes.has(sid)) {
      return this.inFlightRefreshes.get(sid);
    }

    const job = (async () => {
      const current = sessionStore.getSession(sid);
      if (!current?.refreshToken) {
        sessionStore.deleteSession(sid);
        throw new HttpError('Sessão da Kick expirada. Conecte novamente.', 401);
      }

      try {
        const tokenData = await this.refreshAccessToken(current.refreshToken);
        if (!tokenData?.access_token) {
          throw new HttpError('Falha ao renovar token da Kick.', 401);
        }

        const now = Date.now();
        const expiresIn = Number(tokenData.expires_in) || 7200;
        const refreshExpiresIn = Number(tokenData.refresh_expires_in) || 2592000;

        const updated = {
          ...current,
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || current.refreshToken,
          scope: tokenData.scope || current.scope,
          expiresAt: now + Math.max(expiresIn - 60, 30) * 1000,
          refreshExpiresAt: now + refreshExpiresIn * 1000
        };

        sessionStore.setSession(sid, updated);
        return updated;
      } catch (err) {
        if (err instanceof HttpError && (err.status === 400 || err.status === 401)) {
          sessionStore.deleteSession(sid);
          throw new HttpError('Sessão da Kick expirada. Conecte novamente.', 401);
        }
        throw err;
      }
    })().finally(() => {
      this.inFlightRefreshes.delete(sid);
    });

    this.inFlightRefreshes.set(sid, job);
    return job;
  }

  async ensureValidUserSession(sid, sessionStore) {
    const session = sessionStore.getSession(sid);
    if (!session) return null;

    if (session.refreshExpiresAt && Date.now() >= session.refreshExpiresAt) {
      sessionStore.deleteSession(sid);
      throw new HttpError('Sessão da Kick expirada. Conecte novamente.', 401);
    }

    if (!session.accessToken || Date.now() >= (session.expiresAt || 0)) {
      return this.refreshSession(sid, sessionStore);
    }

    return session;
  }

  async withUserAuthRetry(sid, sessionStore, fn) {
    let session = await this.ensureValidUserSession(sid, sessionStore);
    if (!session) {
      throw new HttpError('Usuário não conectado à Kick.', 401);
    }

    try {
      return await fn(session.accessToken, session);
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) {
        session = await this.refreshSession(sid, sessionStore);
        return fn(session.accessToken, session);
      }
      throw err;
    }
  }

  async apiGet(pathWithQuery, token, cacheKey = null, ttlMs = 30000) {
    const run = () =>
      fetchJsonWithRetry(
        `${KICK_PUBLIC_API_BASE}${pathWithQuery}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        },
        { fetchImpl: this.fetchImpl, maxRetries: 2 }
      );

    if (cacheKey) {
      return this.cache.getOrCompute(cacheKey, ttlMs, run);
    }
    return run();
  }

  /**
   * GET /public/v1/users
   */
  async getUsers(token, userIds = []) {
    if (!userIds || userIds.length === 0) {
      const res = await this.apiGet('/public/v1/users', token);
      return Array.isArray(res?.data) ? res.data : [];
    }

    const chunks = [];
    for (let i = 0; i < userIds.length; i += 50) {
      chunks.push(userIds.slice(i, i + 50));
    }

    const results = await Promise.all(
      chunks.map(async (chunk) => {
        const params = new URLSearchParams();
        for (const id of chunk) params.append('id', String(id));
        const query = params.toString();
        const res = await this.apiGet(
          `/public/v1/users?${query}`,
          token,
          `official:users:${query}`,
          60000
        );
        return Array.isArray(res?.data) ? res.data : [];
      })
    );

    return results.flat();
  }

  /**
   * GET /public/v1/channels
   */
  async getChannels(token, { slugs = [], broadcasterUserIds = [] } = {}) {
    if (slugs.length === 0 && broadcasterUserIds.length === 0) {
      const res = await this.apiGet('/public/v1/channels', token);
      return Array.isArray(res?.data) ? res.data : [];
    }

    const useSlugs = slugs.length > 0;
    const items = useSlugs ? slugs : broadcasterUserIds;
    const paramName = useSlugs ? 'slug' : 'broadcaster_user_id';
    const chunks = [];
    for (let i = 0; i < items.length; i += 50) {
      chunks.push(items.slice(i, i + 50));
    }

    const results = await Promise.all(
      chunks.map(async (chunk) => {
        const params = new URLSearchParams();
        for (const item of chunk) params.append(paramName, String(item));
        const query = params.toString();
        const res = await this.apiGet(
          `/public/v1/channels?${query}`,
          token,
          `official:channels:${query}`,
          20000
        );
        return Array.isArray(res?.data) ? res.data : [];
      })
    );

    return results.flat();
  }

  /**
   * GET /public/v1/livestreams
   */
  async getLivestreams(token, { broadcasterUserIds = [], categoryId = null, language = null, limit = 25, sort = 'viewer_count' } = {}) {
    const params = new URLSearchParams();
    for (const id of broadcasterUserIds.slice(0, 50)) {
      params.append('broadcaster_user_id', String(id));
    }
    if (categoryId) params.set('category_id', String(categoryId));
    if (language) params.set('language', String(language));
    if (limit) params.set('limit', String(Math.min(Math.max(Number(limit) || 25, 1), 100)));
    if (sort === 'started_at' || sort === 'viewer_count') {
      params.set('sort', sort);
    }

    const query = params.toString();
    const res = await this.apiGet(
      `/public/v1/livestreams${query ? `?${query}` : ''}`,
      token,
      `official:livestreams:${query}`,
      15000
    );
    return Array.isArray(res?.data) ? res.data : [];
  }

  normalizeChannelToStream(channel, userInfo = null, isFollowed = false) {
    const slug = channel?.slug || '';
    const stream = channel?.stream || {};
    const isLive = Boolean(stream.is_live);
    const categoryName = channel?.category?.name || '';
    const streamerName = userInfo?.name || slug;
    const profilePic = userInfo?.profile_picture || '';

    return {
      platform: 'kick',
      id: `kick-ch-${channel?.broadcaster_user_id || slug}`,
      broadcaster_user_id: channel?.broadcaster_user_id || null,
      slug,
      streamer_name: streamerName,
      profile_picture: profilePic,
      thumbnail_url: stream.thumbnail || channel?.banner_picture || '',
      title: channel?.stream_title || (isLive ? 'Transmissão ao vivo' : 'Offline'),
      category: categoryName,
      viewer_count: isLive ? Number(stream.viewer_count || 0) : 0,
      is_live: isLive,
      started_at: isLive ? (stream.start_time || null) : null,
      stream_url: slug ? `https://kick.com/${slug}` : 'https://kick.com',
      profile_url: slug ? `https://kick.com/${slug}` : 'https://kick.com',
      is_followed: isFollowed
    };
  }

  normalizeOfficialLivestream(item, userMap = new Map(), isFollowed = false) {
    const slug = item?.slug || '';
    const user = userMap.get(item?.broadcaster_user_id);
    const streamerName = user?.name || slug;

    return {
      platform: 'kick',
      id: `kick-live-${item?.broadcaster_user_id || slug}`,
      broadcaster_user_id: item?.broadcaster_user_id || null,
      slug,
      streamer_name: streamerName,
      profile_picture: item?.profile_picture || user?.profile_picture || '',
      thumbnail_url: item?.thumbnail || '',
      title: item?.stream_title || 'Transmissão ao vivo',
      category: item?.category?.name || '',
      viewer_count: Number(item?.viewer_count || 0),
      is_live: true,
      started_at: item?.started_at || null,
      stream_url: slug ? `https://kick.com/${slug}` : 'https://kick.com',
      profile_url: slug ? `https://kick.com/${slug}` : 'https://kick.com',
      is_followed: isFollowed
    };
  }
}

module.exports = {
  KickOfficialApi,
  KICK_AUTH_BASE,
  KICK_PUBLIC_API_BASE
};
