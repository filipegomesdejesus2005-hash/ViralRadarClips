require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const { Readable } = require('stream');

const { HttpError, fetchJsonWithRetry } = require('./services/httpClient');
const { KickSessionStore } = require('./services/kickSessionStore');
const { KickOfficialApi } = require('./services/kickOfficialApi');
const { KickUnofficialApi } = require('./services/kickUnofficialApi');
const {
  KickMediaService,
  sanitizeKickCdnMediaUrl,
  sanitizeSlugForFilename,
  streamLocalMp4WithRange
} = require('./services/kickMediaService');
const {
  ensurePeriodicFiveMinuteCleanup,
  isBlobStorageAvailable,
  safePutBlob
} = require('./services/blobStorageManager');
const { isPostgresConfigured, dbQuery } = require('./services/postgresDb');

function detectPlatform(slug, requestedPlatform) {
  if (requestedPlatform === 'kick' || requestedPlatform === 'twitch') {
    return requestedPlatform;
  }
  return typeof slug === 'string' && slug.startsWith('clip_') ? 'kick' : 'twitch';
}

function computeAccurateViewsPerHour(viewCount, createdAtMs, nowMs = Date.now()) {
  const views = Math.max(0, Number(viewCount) || 0);
  if (views === 0) return 0;
  const elapsedHours = Number.isNaN(createdAtMs)
    ? 1
    : Math.max(0, (nowMs - createdAtMs) / (1000 * 60 * 60));
  // Piso de 1h para evitar picos falsos de 10x em clipes com poucos minutos de vida
  const effectiveHours = Math.max(elapsedHours, 1);
  const rawVph = views / effectiveHours;
  return rawVph >= 10 ? Math.round(rawVph) : Math.round(rawVph * 10) / 10;
}

function sortClipsUnified(clips, sortBy) {
  const copy = [...clips];
  if (sortBy === 'date') {
    copy.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  } else if (sortBy === 'views') {
    copy.sort((a, b) => {
      if ((b.view_count || 0) !== (a.view_count || 0)) {
        return (b.view_count || 0) - (a.view_count || 0);
      }
      return (b.likes_count || 0) - (a.likes_count || 0);
    });
  } else {
    copy.sort((a, b) => {
      const vphDiff = (b.views_per_hour || 0) - (a.views_per_hour || 0);
      if (vphDiff !== 0) return vphDiff;
      if ((b.view_count || 0) !== (a.view_count || 0)) {
        return (b.view_count || 0) - (a.view_count || 0);
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }
  return copy;
}

/**
 * Executa tarefas assíncronas com concorrência estritamente limitada (ex: máx. 2 canais por vez na Kick)
 * para evitar rajadas Promise.all que disparam HTTP 429.
 */
async function mapWithConcurrency(items, maxConcurrency, worker) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const limit = Math.max(1, Math.min(maxConcurrency || 2, list.length));
  const results = new Array(list.length);
  let nextIdx = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (nextIdx < list.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(list[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

function createApp(deps = {}) {
  const app = express();
  app.use(cors());
  const jsonParser = express.json();
  app.use((req, res, next) => {
    if (
      req.path.startsWith('/api/integrations') ||
      req.path.startsWith('/api/auth/instagram') ||
      req.path.startsWith('/api/instagram')
    ) {
      return next();
    }
    return jsonParser(req, res, next);
  });

  const CLIENT_ID = deps.twitchClientId ?? process.env.TWITCH_CLIENT_ID;
  const CLIENT_SECRET = deps.twitchClientSecret ?? process.env.TWITCH_CLIENT_SECRET;
  const REDIRECT_URI = deps.twitchRedirectUri ?? process.env.REDIRECT_URI ?? 'http://localhost:3000/auth/callback';
  const fetchImpl = deps.fetchImpl || fetch;

  const kickSessionStore = deps.kickSessionStore || new KickSessionStore();
  const kickOfficialApi = deps.kickOfficialApi || new KickOfficialApi({ fetchImpl });
  const kickUnofficialApi = deps.kickUnofficialApi || new KickUnofficialApi({ fetchImpl });
  const kickMediaService =
    deps.kickMediaService || new KickMediaService({ kickUnofficialApi, fetchImpl });

  const APP_COOKIE_NAME = 'radar_app_sid';

  app.use(async (req, _res, next) => {
    ensurePeriodicFiveMinuteCleanup();
    kickSessionStore.hydrateFromRequest(req);
    await kickSessionStore.syncRequestFromDb(req);
    next();
  });

  function resolveRequestOrigin(req) {
    const forwardedOrigin = req.headers?.['x-forwarded-origin'];
    if (typeof forwardedOrigin === 'string' && forwardedOrigin.startsWith('http')) {
      return forwardedOrigin.replace(/\/+$/, '');
    }
    const rawHost = req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:3000';
    const host = String(rawHost).split(',')[0].trim();
    const rawProto = req.headers?.['x-forwarded-proto'];
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = typeof rawProto === 'string' && rawProto
      ? rawProto.split(',')[0].trim()
      : (isLocal ? 'http' : 'https');
    return `${proto}://${host}`;
  }

  function resolveTwitchRedirectUri(req) {
    if (deps.twitchRedirectUri) return deps.twitchRedirectUri;
    const origin = resolveRequestOrigin(req);
    const isRemote = !origin.includes('localhost') && !origin.includes('127.0.0.1');
    if (isRemote && (!process.env.REDIRECT_URI || process.env.REDIRECT_URI.includes('localhost'))) {
      return `${origin}/auth/callback`;
    }
    return REDIRECT_URI;
  }

  function resolveKickRedirectUri(req) {
    const origin = resolveRequestOrigin(req);
    const isRemote = !origin.includes('localhost') && !origin.includes('127.0.0.1');
    if (isRemote && (!process.env.KICK_REDIRECT_URI || process.env.KICK_REDIRECT_URI.includes('localhost'))) {
      return `${origin}/auth/kick/callback`;
    }
    return kickOfficialApi.redirectUri;
  }

  function isSecureRequest(req) {
    if (process.env.VERCEL === '1') return true;
    const proto = req?.headers?.['x-forwarded-proto'];
    return typeof proto === 'string' && proto.split(',')[0].trim() === 'https';
  }

  function parseCookieMap(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
    return out;
  }

  function setAppAuthCookie(res, payloadObj, req = null) {
    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const signed = kickSessionStore.signSid(encoded);
    const parts = [
      `${APP_COOKIE_NAME}=${encodeURIComponent(signed)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${30 * 24 * 60 * 60}`
    ];
    if (isSecureRequest(req)) {
      parts.push('Secure');
    }
    res.append('Set-Cookie', parts.join('; '));
  }

  function clearAppAuthCookie(res) {
    res.append('Set-Cookie', `${APP_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }

  const OAUTH_POPUP_COOKIE = 'radar_oauth_popup';

  function setOauthPopupCookie(res, req = null) {
    const parts = [
      `${OAUTH_POPUP_COOKIE}=1`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      'Max-Age=600'
    ];
    if (isSecureRequest(req)) {
      parts.push('Secure');
    }
    res.append('Set-Cookie', parts.join('; '));
  }

  function consumeOauthPopupCookie(req, res) {
    const cookies = parseCookieMap(req.headers?.cookie);
    const isPopup = cookies[OAUTH_POPUP_COOKIE] === '1';
    if (isPopup) {
      res.append('Set-Cookie', `${OAUTH_POPUP_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    }
    return isPopup;
  }

  function completeOauthRedirect(req, res, targetPath, isPopup = false) {
    const safeTarget =
      typeof targetPath === 'string' && targetPath.startsWith('/') ? targetPath : '/dashboard';
    if (!isPopup) {
      return res.redirect(safeTarget);
    }
    const serializedTarget = JSON.stringify(safeTarget);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Viral Radar — Concluindo login...</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #070B0A; color: #F4F7F6; font-family: system-ui, -apple-system, sans-serif; }
    .card { padding: 24px 28px; border-radius: 16px; background: #0B1110; border: 1px solid rgba(255,255,255,0.08); text-align: center; max-width: 360px; }
    a { display: inline-block; margin-top: 14px; color: #34D399; text-decoration: none; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size:15px;font-weight:600;">Redirecionando para o Viral Radar...</div>
    <a id="fallback-link" href=${serializedTarget}>Continuar no Viral Radar</a>
  </div>
  <script>
    (function () {
      var target = ${serializedTarget};
      var payload = { type: 'viral_radar_oauth_result', redirectTo: target, ts: Date.now() };
      var notified = false;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var bc = new BroadcastChannel('viral_radar_oauth');
          bc.postMessage(payload);
          bc.close();
          notified = true;
        }
      } catch (e) {}
      try {
        localStorage.setItem('vr_oauth_complete', JSON.stringify(payload));
        notified = true;
      } catch (e) {}
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          notified = true;
        }
      } catch (e) {}
      if (notified) {
        try { window.close(); } catch (e) {}
      }
      setTimeout(function () {
        window.location.replace(target);
      }, 350);
    })();
  </script>
</body>
</html>`);
  }

  function getAppAuthSession(req) {
    const cookies = parseCookieMap(req.headers?.cookie);
    const verified = kickSessionStore.verifySignedSid(cookies[APP_COOKIE_NAME]);
    if (!verified) return null;
    try {
      return JSON.parse(Buffer.from(verified, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
  }

  function isRequestAuthenticated(req) {
    const appSess = getAppAuthSession(req);
    if (appSess) return true;
    const kickSid = kickSessionStore.getSidFromRequest(req);
    if (kickSid && kickSessionStore.getSession(kickSid)) return true;
    return false;
  }

  // Proteção obrigatória da rota /dashboard (e bloqueio de acesso direto a /dashboard.html)
  const nextHandler = deps.nextHandler || null;

  app.get('/dashboard.html', (req, res) => {
    if (!isRequestAuthenticated(req)) {
      return res.redirect(302, '/');
    }
    return res.redirect(302, '/dashboard');
  });

  app.get('/dashboard', (req, res) => {
    if (!isRequestAuthenticated(req)) {
      return res.redirect(302, '/');
    }
    res.setHeader('Cache-Control', 'no-store');
    if (nextHandler) {
      return nextHandler(req, res);
    }
    return res.sendFile('dashboard.html', { root: path.join(__dirname, 'legacy-public') });
  });

  if (!nextHandler && !deps.serverlessMode) {
    app.use(express.static(path.join(__dirname, 'legacy-public')));
  }

  let cachedAppToken = null;
  let appTokenExpiration = 0;

  async function getTwitchAppToken() {
    if (cachedAppToken && Date.now() < appTokenExpiration) {
      return cachedAppToken;
    }

    const url = `https://id.twitch.tv/oauth2/token?client_id=${CLIENT_ID}&client_secret=${CLIENT_SECRET}&grant_type=client_credentials`;
    const response = await fetchImpl(url, { method: 'POST' });
    const data = await response.json();

    if (!data.access_token) {
      throw new Error('Falha ao autenticar App na Twitch.');
    }

    cachedAppToken = data.access_token;
    appTokenExpiration = Date.now() + (data.expires_in - 300) * 1000;
    return cachedAppToken;
  }

  async function getTwitchBroadcaster(username, token) {
    const response = await fetchImpl(
      `https://api.twitch.tv/helix/users?login=${encodeURIComponent(username)}`,
      {
        headers: {
          'Client-ID': CLIENT_ID,
          Authorization: `Bearer ${token}`
        }
      }
    );
    const data = await response.json();
    return data.data && data.data.length > 0 ? data.data[0] : null;
  }

  async function resolveTwitchClipMp4Url(slug) {
    try {
      const gqlResponse = await fetchImpl('https://gql.twitch.tv/gql', {
        method: 'POST',
        headers: {
          'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          operationName: 'VideoAccessToken_Clip',
          variables: { slug },
          extensions: {
            persistedQuery: {
              version: 1,
              sha256Hash: '36b89d2507fce29e5ca551df756d27c1cfe079e2609642b4390aa4c35796eb11'
            }
          }
        })
      });

      const gqlData = await gqlResponse.json();
      const clipData = gqlData?.data?.clip;

      if (clipData && clipData.videoQualities && clipData.videoQualities.length > 0) {
        const bestQuality = clipData.videoQualities[0];
        const token = clipData.playbackAccessToken.value;
        const sig = clipData.playbackAccessToken.signature;
        return {
          url: `${bestQuality.sourceURL}?sig=${sig}&token=${encodeURIComponent(token)}`,
          quality: bestQuality.quality
        };
      }
    } catch (e) {
      console.warn('GraphQL falhou, tentando fallback via Helix API...', e.message);
    }

    const appToken = await getTwitchAppToken();
    const helixRes = await fetchImpl(`https://api.twitch.tv/helix/clips?id=${encodeURIComponent(slug)}`, {
      headers: {
        'Client-ID': CLIENT_ID,
        Authorization: `Bearer ${appToken}`
      }
    });
    const helixData = await helixRes.json();
    const clip = helixData?.data?.[0];

    if (clip && clip.thumbnail_url) {
      const mp4Url = clip.thumbnail_url.replace(/-preview-\d+x\d+\.jpg$/, '.mp4');
      return { url: mp4Url, quality: 'source' };
    }

    return null;
  }

  async function withKickOfficialAuth(sid, fn) {
    const existing = kickSessionStore.getSession(sid);
    if (existing) {
      try {
        const result = await kickOfficialApi.withUserAuthRetry(sid, kickSessionStore, (token) =>
          fn(token, 'user')
        );
        return { usedAuth: true, mode: 'user', result };
      } catch (err) {
        if (err instanceof HttpError && err.status === 401) {
          return { usedAuth: false, mode: 'expired', result: null };
        }
        throw err;
      }
    }

    if (kickOfficialApi.isConfigured()) {
      let appToken = await kickOfficialApi.getAppAccessToken();
      if (appToken) {
        try {
          const result = await fn(appToken, 'app');
          return { usedAuth: true, mode: 'app', result };
        } catch (err) {
          if (err instanceof HttpError && err.status === 401) {
            kickOfficialApi.appToken = null;
            kickOfficialApi.appTokenExpiresAt = 0;
            appToken = await kickOfficialApi.getAppAccessToken();
            const result = await fn(appToken, 'app');
            return { usedAuth: true, mode: 'app', result };
          }
          throw err;
        }
      }
    }

    return { usedAuth: false, mode: 'none', result: null };
  }

  function handleRouteError(res, err, fallbackMessage) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error(fallbackMessage, err);
    return res.status(500).json({ error: err.message || fallbackMessage });
  }

  // ==========================================
  // 1. TWITCH OAUTH & FEED DE SEGUIDOS (INALTERADO + LIVESTREAMS)
  // ==========================================
  async function resolveActiveTwitchToken(req, res) {
    const authHeader = req.headers?.authorization || '';
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer && bearer !== 'cookie') {
      return bearer;
    }

    const sid = kickSessionStore.getSidFromRequest(req);
    if (!sid) return '';
    const twSess = kickSessionStore.getTwitchSession(sid);
    if (!twSess?.accessToken) return '';

    // Renova automaticamente caso faltem menos de 2 min para expirar e exista refreshToken
    if (
      twSess.expiresAt &&
      Date.now() > twSess.expiresAt - 120000 &&
      twSess.refreshToken &&
      CLIENT_ID &&
      CLIENT_SECRET
    ) {
      try {
        const refreshBody = new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: twSess.refreshToken,
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET
        });
        const r = await fetchImpl('https://id.twitch.tv/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: refreshBody.toString()
        });
        if (r.ok) {
          const data = await r.json();
          if (data?.access_token) {
            const updated = {
              ...twSess,
              accessToken: data.access_token,
              refreshToken: data.refresh_token || twSess.refreshToken,
              expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : twSess.expiresAt
            };
            kickSessionStore.setTwitchSession(sid, updated);
            kickSessionStore.setTwitchSessionCookie(res, updated, req);
            await kickSessionStore.flushDb();
            return updated.accessToken;
          }
        }
      } catch {
        // fallback to current token
      }
    }

    return twSess.accessToken;
  }

  app.get('/auth/twitch', (req, res) => {
    const isPopup = req.query?.popup === '1';
    if (!CLIENT_ID || !CLIENT_SECRET) {
      return completeOauthRedirect(req, res, '/?auth_error=not_configured', isPopup);
    }
    if (isPopup) {
      setOauthPopupCookie(res, req);
    }
    kickSessionStore.ensureSid(req, res);
    const state = crypto.randomBytes(24).toString('base64url');
    kickSessionStore.setTwitchOauthStateCookie(res, state, req);
    const scope = 'user:read:follows';
    const redirectUri = resolveTwitchRedirectUri(req);
    const forceVerify =
      req.query?.force_verify === '1' || req.query?.switch === '1' ? '&force_verify=true' : '';
    const authUrl = `https://id.twitch.tv/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${scope}&state=${encodeURIComponent(state)}${forceVerify}`;
    res.redirect(authUrl);
  });

  app.get('/auth/callback', async (req, res) => {
    const { code, error, state } = req.query;
    const isPopup = consumeOauthPopupCookie(req, res);

    if (error || !code) {
      return completeOauthRedirect(req, res, '/?auth_error=access_denied', isPopup);
    }

    const expectedState = kickSessionStore.consumeTwitchOauthState(req, res);
    if (expectedState && (!state || String(state) !== expectedState)) {
      return completeOauthRedirect(req, res, '/?auth_error=invalid_state', isPopup);
    }

    try {
      const redirectUri = resolveTwitchRedirectUri(req);
      const tokenUrl = `https://id.twitch.tv/oauth2/token?client_id=${CLIENT_ID}&client_secret=${CLIENT_SECRET}&code=${code}&grant_type=authorization_code&redirect_uri=${encodeURIComponent(redirectUri)}`;
      const tokenRes = await fetchImpl(tokenUrl, { method: 'POST' });
      const tokenData = await tokenRes.json();

      if (!tokenData.access_token) {
        throw new Error('Não foi possível obter o token do usuário.');
      }

      let twitchUser = null;
      try {
        const uRes = await fetchImpl('https://api.twitch.tv/helix/users', {
          headers: {
            'Client-ID': CLIENT_ID,
            Authorization: `Bearer ${tokenData.access_token}`
          }
        });
        if (uRes.ok) {
          const uJson = await uRes.json();
          twitchUser = uJson.data?.[0] || null;
        }
      } catch {
        // user profile will still be fetched on /api/followed-feed
      }

      const sid = kickSessionStore.ensureSid(req, res);
      const twPayload = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || null,
        expiresAt: tokenData.expires_in ? Date.now() + Number(tokenData.expires_in) * 1000 : null,
        user: twitchUser
          ? {
              id: twitchUser.id,
              login: twitchUser.login,
              display_name: twitchUser.display_name,
              profile_image_url: twitchUser.profile_image_url
            }
          : null
      };
      kickSessionStore.setTwitchSession(sid, twPayload);
      kickSessionStore.setTwitchSessionCookie(res, twPayload, req);
      await kickSessionStore.flushDb();

      setAppAuthCookie(
        res,
        {
          provider: 'twitch',
          userId: twitchUser?.id ? String(twitchUser.id) : sid,
          username: twitchUser?.display_name || undefined,
          createdAt: Date.now()
        },
        req
      );
      return completeOauthRedirect(req, res, '/dashboard?twitch_connected=1', isPopup);
    } catch (err) {
      console.error(err);
      return completeOauthRedirect(req, res, '/?auth_error=token_failed', isPopup);
    }
  });

  app.post('/api/twitch/logout', async (req, res) => {
    const sid = kickSessionStore.getSidFromRequest(req);
    if (sid) {
      const twSess = kickSessionStore.getTwitchSession(sid);
      if (twSess?.accessToken && CLIENT_ID) {
        const revokeBody = new URLSearchParams({
          client_id: CLIENT_ID,
          token: twSess.accessToken
        });
        await fetchImpl('https://id.twitch.tv/oauth2/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: revokeBody.toString()
        }).catch(() => {});
      }
      kickSessionStore.deleteTwitchSession(sid);
      await kickSessionStore.flushDb();
    }
    kickSessionStore.clearTwitchSessionCookie(res);
    const hasRemainingKick = Boolean(sid && kickSessionStore.getSession(sid));
    if (!hasRemainingKick) {
      clearAppAuthCookie(res);
    }
    return res.json({
      ok: true,
      hasRemainingSession: hasRemainingKick,
      redirectTo: hasRemainingKick ? null : '/?switch=1'
    });
  });

  // ==========================================
  // 1.1 SESSÃO DA APLICAÇÃO (ACESSO RÁPIDO, STATUS E LOGOUT GLOBAL)
  // ==========================================
  app.get('/api/auth/status', (req, res) => {
    const appSess = getAppAuthSession(req);
    const kickSid = kickSessionStore.getSidFromRequest(req);
    const kickSess = kickSid ? kickSessionStore.getSession(kickSid) : null;
    const twitchSess = kickSid ? kickSessionStore.getTwitchSession(kickSid) : null;
    const authenticated = Boolean(appSess || kickSess || twitchSess);

    return res.json({
      authenticated,
      provider: appSess?.provider || (kickSess ? 'kick' : twitchSess ? 'twitch' : null),
      quickUser: appSess?.username || null,
      kickAuthenticated: Boolean(kickSess),
      twitchAuthenticated: Boolean(twitchSess)
    });
  });

  app.post('/api/auth/quick-login', async (req, res) => {
    try {
      const username = String(req.body?.username || '').trim();
      const platform = req.body?.platform === 'kick' || req.body?.platform === 'twitch'
        ? req.body.platform
        : 'all';

      const sid = kickSessionStore.ensureSid(req, res);
      setAppAuthCookie(res, {
        provider: 'quick',
        userId: sid,
        username: username || 'Criador',
        createdAt: Date.now()
      }, req);

      if (username && platform === 'kick') {
        const ownerKey = kickSessionStore.getOwnerKey(sid);
        const pub = await kickUnofficialApi.getPublicChannel(username).catch(() => null);
        if (pub) {
          kickSessionStore.addFollowedChannel(ownerKey, {
            slug: pub.slug,
            name: pub.name,
            profile_picture: pub.profile_picture,
            broadcaster_user_id: pub.broadcaster_user_id
          });
        }
      }

      const redirectTo = username
        ? `/dashboard?search=${encodeURIComponent(username)}&platform=${encodeURIComponent(platform)}`
        : '/dashboard';

      return res.json({ ok: true, redirectTo });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao iniciar sessão no Viral Radar.');
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    const kickSid = kickSessionStore.getSidFromRequest(req);
    if (kickSid) {
      const sess = kickSessionStore.getSession(kickSid);
      if (sess?.accessToken) {
        await kickOfficialApi.revokeToken(sess.accessToken, 'access_token');
      }
      if (sess?.refreshToken) {
        await kickOfficialApi.revokeToken(sess.refreshToken, 'refresh_token');
      }
      kickSessionStore.deleteSession(kickSid);
      kickSessionStore.deleteTwitchSession(kickSid);
      await kickSessionStore.flushDb();
    }
    kickSessionStore.clearSessionCookie(res);
    kickSessionStore.clearTwitchSessionCookie(res);
    clearAppAuthCookie(res);
    return res.json({ ok: true, redirectTo: '/' });
  });

  app.get('/api/followed-feed', async (req, res) => {
    const userToken = await resolveActiveTwitchToken(req, res);
    if (!userToken) {
      return res.status(401).json({ error: 'Token do usuário não fornecido.' });
    }

    const days = parseInt(req.query.days, 10) || 1;
    const sortBy = req.query.sort || 'velocity';

    try {
      const userRes = await fetchImpl('https://api.twitch.tv/helix/users', {
        headers: {
          'Client-ID': CLIENT_ID,
          Authorization: `Bearer ${userToken}`
        }
      });
      const userData = await userRes.json();
      if (!userData.data || userData.data.length === 0) {
        return res.status(401).json({ error: 'Sessão expirada. Conecte novamente.' });
      }
      const currentUser = userData.data[0];

      const followedRes = await fetchImpl(
        `https://api.twitch.tv/helix/channels/followed?user_id=${currentUser.id}&first=100`,
        {
          headers: {
            'Client-ID': CLIENT_ID,
            Authorization: `Bearer ${userToken}`
          }
        }
      );
      const followedData = await followedRes.json();
      const followedChannels = followedData.data || [];

      if (followedChannels.length === 0) {
        return res.json({ user: currentUser, channels: [], clips: [], livestreams: [] });
      }

      const idsQuery = followedChannels.map((c) => `id=${c.broadcaster_id}`).join('&');
      const profilesRes = await fetchImpl(`https://api.twitch.tv/helix/users?${idsQuery}`, {
        headers: {
          'Client-ID': CLIENT_ID,
          Authorization: `Bearer ${userToken}`
        }
      });
      const profilesData = await profilesRes.json();
      const profilesMap = {};
      (profilesData.data || []).forEach((p) => {
        profilesMap[p.id] = p.profile_image_url;
      });

      const streamsQuery = followedChannels.slice(0, 100).map((c) => `user_id=${c.broadcaster_id}`).join('&');
      const liveByUserId = new Map();
      let livestreams = [];

      try {
        const streamsRes = await fetchImpl(`https://api.twitch.tv/helix/streams?${streamsQuery}`, {
          headers: {
            'Client-ID': CLIENT_ID,
            Authorization: `Bearer ${userToken}`
          }
        });
        if (streamsRes.ok) {
          const streamsData = await streamsRes.json();
          for (const st of streamsData.data || []) {
            liveByUserId.set(st.user_id, st);
            livestreams.push({
              platform: 'twitch',
              id: `twitch-live-${st.id}`,
              broadcaster_user_id: st.user_id,
              slug: st.user_login,
              streamer_name: st.user_name,
              profile_picture: profilesMap[st.user_id] || '',
              thumbnail_url: (st.thumbnail_url || '').replace('{width}', '640').replace('{height}', '360'),
              title: st.title || 'Ao vivo na Twitch',
              category: st.game_name || '',
              viewer_count: Number(st.viewer_count || 0),
              is_live: true,
              started_at: st.started_at || null,
              stream_url: `https://twitch.tv/${st.user_login}`,
              profile_url: `https://twitch.tv/${st.user_login}`,
              is_followed: true
            });
          }
        }
      } catch (streamErr) {
        console.warn('Falha ao buscar streams ao vivo da Twitch:', streamErr.message);
      }

      const enrichedChannels = followedChannels.map((ch) => ({
        id: ch.broadcaster_id,
        platform: 'twitch',
        login: ch.broadcaster_login,
        slug: ch.broadcaster_login,
        name: ch.broadcaster_name,
        avatar: profilesMap[ch.broadcaster_id] || '',
        is_live: liveByUserId.has(ch.broadcaster_id),
        viewer_count: liveByUserId.get(ch.broadcaster_id)?.viewer_count || 0,
        profile_url: `https://twitch.tv/${ch.broadcaster_login}`
      }));

      const includeClips = req.query.include_clips !== '0';
      if (!includeClips) {
        return res.json({
          user: {
            display_name: currentUser.display_name,
            profile_image_url: currentUser.profile_image_url
          },
          channels: enrichedChannels,
          livestreams,
          totalClipsCount: 0,
          monitoredChannelsCount: enrichedChannels.length,
          totalFollowedCount: enrichedChannels.length,
          clips: []
        });
      }

      const now = Date.now();
      const startedAtMs = now - days * 24 * 60 * 60 * 1000;
      const startedAt = new Date(startedAtMs).toISOString();
      // Prioriza canais AO VIVO (por audiência) antes de cortar a janela de varredura
      const prioritizedChannels = [...enrichedChannels].sort((a, b) => {
        if (Boolean(a.is_live) !== Boolean(b.is_live)) {
          return a.is_live ? -1 : 1;
        }
        return (b.viewer_count || 0) - (a.viewer_count || 0);
      });
      const channelsToFetch = prioritizedChannels.slice(0, 30);

      const clipsPromises = channelsToFetch.map(async (channel) => {
        const url = `https://api.twitch.tv/helix/clips?broadcaster_id=${channel.id}&first=15&started_at=${startedAt}`;
        const r = await fetchImpl(url, {
          headers: {
            'Client-ID': CLIENT_ID,
            Authorization: `Bearer ${userToken}`
          }
        });
        const d = await r.json().catch(() => ({}));
        return (d.data || [])
          .filter((clip) => {
            if (!clip?.created_at) return true;
            const ms = new Date(clip.created_at).getTime();
            return Number.isNaN(ms) || ms >= startedAtMs;
          })
          .map((clip) => {
            const createdAt = clip.created_at ? new Date(clip.created_at).getTime() : NaN;
            return {
              id: clip.id,
              platform: 'twitch',
              title: clip.title,
              url: clip.url,
              channel_url: `https://twitch.tv/${channel.login}`,
              broadcaster_name: clip.broadcaster_name,
              broadcaster_slug: channel.login,
              broadcaster_avatar: channel.avatar,
              creator_id: clip.creator_id ? String(clip.creator_id) : null,
              creator_name: clip.creator_name,
              view_count: Number(clip.view_count || 0),
              likes_count: 0,
              thumbnail_url: clip.thumbnail_url,
              duration: clip.duration,
              vod_offset: clip.vod_offset != null ? Number(clip.vod_offset) : null,
              created_at: clip.created_at,
              views_per_hour: computeAccurateViewsPerHour(clip.view_count, createdAt, now)
            };
          });
      });

      const clipsArrays = await Promise.all(clipsPromises);
      const uniqueClipsMap = new Map();
      for (const clip of clipsArrays.flat()) {
        if (clip?.id && !uniqueClipsMap.has(clip.id)) {
          uniqueClipsMap.set(clip.id, clip);
        }
      }
      const allClips = sortClipsUnified(Array.from(uniqueClipsMap.values()), sortBy);

      // Indexação passiva instantânea de clipes criados pelo próprio usuário logado na Twitch
      if (currentUser?.id) {
        const twUid = String(currentUser.id);
        const twLogin = String(currentUser.login || '').toLowerCase();
        const twDisp = String(currentUser.display_name || '').toLowerCase();
        const myFeedClips = allClips.filter((c) => {
          if (c.creator_id && String(c.creator_id) === twUid) return true;
          const cn = String(c.creator_name || '').trim().toLowerCase();
          return Boolean(cn && (cn === twLogin || (twDisp && cn === twDisp)));
        });
        if (myFeedClips.length > 0) {
          saveUserAuthoredClips(`twitch:${twUid}`, 'twitch', myFeedClips);
        }
      }

      res.json({
        user: {
          display_name: currentUser.display_name,
          profile_image_url: currentUser.profile_image_url
        },
        channels: enrichedChannels,
        livestreams,
        totalClipsCount: allClips.length,
        monitoredChannelsCount: channelsToFetch.length,
        totalFollowedCount: enrichedChannels.length,
        clips: allClips.slice(0, 80)
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Erro ao carregar feed de seguidos.' });
    }
  });

  // ==========================================
  // 2. KICK OAUTH 2.1 + PKCE (TOKENS APENAS NO SERVIDOR)
  // ==========================================
  app.get('/auth/kick', (req, res) => {
    const isPopup = req.query?.popup === '1';
    if (!kickOfficialApi.isConfigured()) {
      return completeOauthRedirect(req, res, '/?kick_auth_error=not_configured', isPopup);
    }
    if (isPopup) {
      setOauthPopupCookie(res, req);
    }

    const sid = kickSessionStore.ensureSid(req, res);
    const state = crypto.randomBytes(24).toString('base64url');
    const { codeVerifier, codeChallenge } = kickOfficialApi.generatePkcePair();
    const redirectUri = resolveKickRedirectUri(req);

    kickSessionStore.savePkceState(state, { codeVerifier, sid, redirectUri });
    kickSessionStore.setPkceCookie(
      res,
      { state, codeVerifier, sid, redirectUri, createdAt: Date.now() },
      req
    );
    const authUrl = kickOfficialApi.buildAuthorizeUrl({ state, codeChallenge, redirectUri });
    return res.redirect(authUrl);
  });

  app.get('/auth/kick/callback', async (req, res) => {
    const { code, state, error } = req.query;
    const isPopup = consumeOauthPopupCookie(req, res);

    if (error || !code || !state) {
      return completeOauthRedirect(req, res, '/?kick_auth_error=access_denied', isPopup);
    }

    const pkceEntry = kickSessionStore.consumePkceFromRequest(req, res, String(state));
    if (!pkceEntry) {
      return completeOauthRedirect(req, res, '/?kick_auth_error=invalid_state', isPopup);
    }

    try {
      const redirectUri = pkceEntry.redirectUri || resolveKickRedirectUri(req);
      const tokenData = await kickOfficialApi.exchangeCodeForTokens({
        code: String(code),
        codeVerifier: pkceEntry.codeVerifier,
        redirectUri
      });

      if (!tokenData?.access_token) {
        throw new Error('Token de acesso da Kick não retornado.');
      }

      const users = await kickOfficialApi.getUsers(tokenData.access_token);
      const kickUser = users[0] || {};
      const userSummary = {
        user_id: kickUser.user_id || null,
        name: kickUser.name || kickUser.username || 'Usuário Kick',
        username: kickUser.username || kickUser.name || '',
        profile_picture: kickUser.profile_picture || ''
      };

      const now = Date.now();
      const expiresIn = Number(tokenData.expires_in) || 7200;
      const refreshExpiresIn = Number(tokenData.refresh_expires_in) || 2592000;

      const sid = pkceEntry.sid || kickSessionStore.ensureSid(req, res);
      const sessionPayload = {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || '',
        scope: tokenData.scope || kickOfficialApi.scopes,
        expiresAt: now + Math.max(expiresIn - 60, 30) * 1000,
        refreshExpiresAt: now + refreshExpiresIn * 1000,
        user: userSummary
      };
      kickSessionStore.setSidCookie(res, sid, req);
      kickSessionStore.setSession(sid, sessionPayload);
      kickSessionStore.setSessionCookie(res, sessionPayload, req);

      if (userSummary.user_id) {
        kickSessionStore.mergeAnonFollowsIntoUser(sid, userSummary.user_id);
      }

      setAppAuthCookie(
        res,
        {
          provider: 'kick',
          userId: userSummary.user_id ? String(userSummary.user_id) : sid,
          username: userSummary.username || userSummary.name || undefined,
          createdAt: Date.now()
        },
        req
      );
      return completeOauthRedirect(req, res, '/dashboard?kick_connected=1', isPopup);
    } catch (err) {
      console.error('Erro no callback OAuth da Kick:', err);
      return completeOauthRedirect(req, res, '/?kick_auth_error=token_failed', isPopup);
    }
  });

  app.get('/api/kick/session', async (req, res) => {
    const sid = kickSessionStore.getSidFromRequest(req);
    const configured = kickOfficialApi.isConfigured();

    if (!sid) {
      return res.json({ configured, authenticated: false, expired: false, user: null });
    }

    const existing = kickSessionStore.getSession(sid);
    if (!existing) {
      return res.json({ configured, authenticated: false, expired: false, user: null });
    }

    try {
      const validSession = await kickOfficialApi.ensureValidUserSession(sid, kickSessionStore);
      if (!validSession) {
        return res.json({ configured, authenticated: false, expired: false, user: null });
      }
      return res.json({
        configured,
        authenticated: true,
        expired: false,
        user: validSession.user
      });
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) {
        return res.json({
          configured,
          authenticated: false,
          expired: true,
          user: null,
          message: err.message
        });
      }
      return handleRouteError(res, err, 'Erro ao validar sessão da Kick.');
    }
  });

  app.post('/api/kick/logout', async (req, res) => {
    const sid = kickSessionStore.getSidFromRequest(req);
    if (sid) {
      const sess = kickSessionStore.getSession(sid);
      if (sess?.accessToken) {
        await kickOfficialApi.revokeToken(sess.accessToken, 'access_token');
      }
      if (sess?.refreshToken) {
        await kickOfficialApi.revokeToken(sess.refreshToken, 'refresh_token');
      }
      kickSessionStore.deleteSession(sid);
      await kickSessionStore.flushDb();
    }
    kickSessionStore.clearSessionCookie(res);
    const hasRemainingTwitch = Boolean(sid && kickSessionStore.getTwitchSession(sid));
    if (!hasRemainingTwitch) {
      clearAppAuthCookie(res);
    }
    return res.json({
      ok: true,
      hasRemainingSession: hasRemainingTwitch,
      redirectTo: hasRemainingTwitch ? null : '/?switch=1'
    });
  });

  // ==========================================
  // 2.1 CANAIS SEGUIDOS DA KICK (PERSISTIDOS + AUTO-SYNC)
  // ==========================================
  function chunkArray(arr, size = 50) {
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }

  async function fetchOfficialChannelsBatched(token, slugs) {
    const out = [];
    for (const batch of chunkArray(slugs, 50)) {
      if (batch.length === 0) continue;
      const res = await kickOfficialApi.getChannels(token, { slugs: batch });
      out.push(...res);
    }
    return out;
  }

  async function fetchOfficialUsersBatched(token, userIds) {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const out = [];
    for (const batch of chunkArray(uniqueIds, 50)) {
      if (batch.length === 0) continue;
      const res = await kickOfficialApi.getUsers(token, batch);
      out.push(...res);
    }
    return out;
  }

  app.get('/api/kick/follows', async (req, res) => {
    try {
      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);
      const webToken = kickSessionStore.getWebSessionToken(ownerKey);
      let webAutoSyncConnected = Boolean(webToken);
      let autoSyncError = null;

      if (webToken) {
        try {
          const liveFollowed = await kickUnofficialApi.getFollowedChannelsWithWebToken(webToken, {
            bypassCache: req.query.force_sync === '1'
          });
          if (liveFollowed.length > 0) {
            kickSessionStore.addFollowedChannelsBulk(ownerKey, liveFollowed);
          }
        } catch (err) {
          if (err instanceof HttpError && err.status === 401) {
            kickSessionStore.deleteWebSessionToken(ownerKey);
            webAutoSyncConnected = false;
            autoSyncError = 'Token de sessão web da Kick expirou.';
          } else {
            autoSyncError = err.message || 'Falha temporária no auto-sync da Kick.';
          }
        }
      }

      const saved = kickSessionStore.listFollowedChannels(ownerKey);

      if (saved.length === 0) {
        return res.json({
          channels: [],
          officialFollowApiSupported: false,
          webAutoSyncConnected,
          autoSyncError
        });
      }

      const authExec = await withKickOfficialAuth(sid, async (token) => {
        const slugs = saved.map((c) => c.slug);
        const officialChannels = await fetchOfficialChannelsBatched(token, slugs);
        const userIds = officialChannels.map((c) => c.broadcaster_user_id).filter(Boolean);
        const users = userIds.length > 0 ? await fetchOfficialUsersBatched(token, userIds) : [];
        const userMap = new Map(users.map((u) => [u.user_id, u]));
        const chMap = new Map(officialChannels.map((c) => [String(c.slug).toLowerCase(), c]));

        return saved.map((item) => {
          const ch = chMap.get(item.slug);
          const u = ch ? userMap.get(ch.broadcaster_user_id) : null;
          const isLive = Boolean(ch?.stream?.is_live);
          return {
            slug: item.slug,
            platform: 'kick',
            name: u?.name || item.name || item.slug,
            avatar: u?.profile_picture || item.profile_picture || '',
            broadcaster_user_id: ch?.broadcaster_user_id || item.broadcaster_user_id || null,
            is_live: isLive,
            viewer_count: isLive ? Number(ch?.stream?.viewer_count || 0) : 0,
            profile_url: `https://kick.com/${item.slug}`
          };
        });
      });

      let enriched = authExec.result;

      if (!authExec.usedAuth) {
        const channelsData = await Promise.all(
          saved.map((item) => kickUnofficialApi.getPublicChannel(item.slug).catch(() => null))
        );
        enriched = saved.map((item, idx) => {
          const pub = channelsData[idx];
          return {
            slug: item.slug,
            platform: 'kick',
            name: pub?.name || item.name || item.slug,
            avatar: pub?.profile_picture || item.profile_picture || '',
            broadcaster_user_id: pub?.broadcaster_user_id || item.broadcaster_user_id || null,
            is_live: Boolean(pub?.stream?.is_live),
            viewer_count: pub?.stream?.is_live ? Number(pub.stream.viewer_count || 0) : 0,
            profile_url: `https://kick.com/${item.slug}`
          };
        });
      }

      return res.json({
        channels: enriched,
        officialFollowApiSupported: false,
        webAutoSyncConnected,
        autoSyncError
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao listar canais seguidos da Kick.');
    }
  });

  app.post('/api/kick/follows', async (req, res) => {
    try {
      const rawUsername = String(req.body?.username || '').trim().toLowerCase();
      if (!rawUsername) {
        return res.status(400).json({ error: 'Informe o nome do canal da Kick.' });
      }

      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);

      const authExec = await withKickOfficialAuth(sid, async (token) => {
        const officialChannels = await kickOfficialApi.getChannels(token, {
          slugs: [rawUsername]
        });
        if (officialChannels.length === 0) return null;
        const ch = officialChannels[0];
        const users = ch.broadcaster_user_id
          ? await kickOfficialApi.getUsers(token, [ch.broadcaster_user_id])
          : [];
        const u = users[0];
        return {
          slug: ch.slug || rawUsername,
          name: u?.name || ch.slug || rawUsername,
          profile_picture: u?.profile_picture || '',
          broadcaster_user_id: ch.broadcaster_user_id || null
        };
      });

      let channelRecord = authExec.result;

      if (!channelRecord) {
        const pub = await kickUnofficialApi.getPublicChannel(rawUsername);
        if (!pub) {
          return res.status(404).json({ error: `Canal "${rawUsername}" não encontrado na Kick.` });
        }
        channelRecord = {
          slug: pub.slug,
          name: pub.name,
          profile_picture: pub.profile_picture,
          broadcaster_user_id: pub.broadcaster_user_id
        };
      }

      const updated = kickSessionStore.addFollowedChannel(ownerKey, channelRecord);
      kickSessionStore.setFollowsCookie(res, updated, req);
      return res.status(201).json({ channel: channelRecord, channels: updated });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao seguir canal da Kick.');
    }
  });

  app.delete('/api/kick/follows/:slug', (req, res) => {
    const sid = kickSessionStore.ensureSid(req, res);
    const ownerKey = kickSessionStore.getOwnerKey(sid);
    const updated = kickSessionStore.removeFollowedChannel(ownerKey, req.params.slug);
    kickSessionStore.setFollowsCookie(res, updated, req);
    return res.json({ channels: updated });
  });

  // Importação em lote de canais seguidos na Kick (Bookmarklet 1-clique, JSON oficial de kick.com ou lista de nomes)
  app.post('/api/kick/follows/import', async (req, res) => {
    try {
      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);
      const rawPayload = req.body?.payload ?? req.body?.channels ?? req.body?.text ?? '';
      const parsed = kickUnofficialApi.parseFollowedChannelsPayload(rawPayload);

      if (parsed.length === 0) {
        return res.status(400).json({
          error: 'Nenhum canal válido encontrado nos dados enviados.'
        });
      }

      // Se vieram apenas slugs sem avatar/nome completo, enriquece em lote via API Oficial v1
      const needsEnrich = parsed.filter((c) => !c.profile_picture);
      if (needsEnrich.length > 0) {
        const authExec = await withKickOfficialAuth(sid, async (token) => {
          const official = await fetchOfficialChannelsBatched(
            token,
            needsEnrich.map((c) => c.slug)
          );
          const uIds = official.map((c) => c.broadcaster_user_id).filter(Boolean);
          const users = uIds.length > 0 ? await fetchOfficialUsersBatched(token, uIds) : [];
          const uMap = new Map(users.map((u) => [u.user_id, u]));
          return new Map(
            official.map((c) => {
              const u = uMap.get(c.broadcaster_user_id);
              return [
                String(c.slug).toLowerCase(),
                {
                  slug: String(c.slug).toLowerCase(),
                  name: u?.name || c.slug,
                  profile_picture: u?.profile_picture || '',
                  broadcaster_user_id: c.broadcaster_user_id || null
                }
              ];
            })
          );
        });

        if (authExec.usedAuth && authExec.result) {
          for (let i = 0; i < parsed.length; i += 1) {
            const hit = authExec.result.get(parsed[i].slug);
            if (hit) {
              parsed[i] = { ...parsed[i], ...hit };
            }
          }
        }
      }

      const { channels, addedCount } = kickSessionStore.addFollowedChannelsBulk(ownerKey, parsed);
      kickSessionStore.setFollowsCookie(res, channels, req);
      return res.json({
        ok: true,
        importedCount: parsed.length,
        addedCount,
        totalCount: channels.length
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao importar canais seguidos da Kick.');
    }
  });

  // Ativa Auto-Sync contínuo via session_token web da Kick (armazenado criptografado apenas no servidor)
  app.post('/api/kick/follows/sync-web-token', async (req, res) => {
    try {
      const rawToken = String(req.body?.sessionToken || '').trim();
      if (!rawToken) {
        return res.status(400).json({ error: 'Informe o token de sessão web da Kick.' });
      }

      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);

      const liveChannels = await kickUnofficialApi.getFollowedChannelsWithWebToken(rawToken, {
        bypassCache: true
      });
      const cleanToken = kickUnofficialApi.normalizeWebSessionToken(rawToken);
      kickSessionStore.setWebSessionToken(ownerKey, cleanToken);

      const { channels, addedCount } = kickSessionStore.addFollowedChannelsBulk(
        ownerKey,
        liveChannels
      );
      kickSessionStore.setFollowsCookie(res, channels, req);

      return res.json({
        ok: true,
        webAutoSyncConnected: true,
        syncedCount: liveChannels.length,
        addedCount,
        totalCount: channels.length
      });
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        return res.status(err.status).json({
          error:
            err.status === 401
              ? 'Token de sessão inválido ou expirado na Kick.'
              : 'A Kick bloqueou a consulta direta pelo servidor (403). Use a aba "Sincronizar 1-Clique" logo acima para importar direto pelo seu navegador!'
        });
      }
      return handleRouteError(res, err, 'Erro ao sincronizar seguidos com token da Kick.');
    }
  });

  app.delete('/api/kick/follows/sync-web-token', (req, res) => {
    const sid = kickSessionStore.ensureSid(req, res);
    const ownerKey = kickSessionStore.getOwnerKey(sid);
    kickSessionStore.deleteWebSessionToken(ownerKey);
    return res.json({ ok: true, webAutoSyncConnected: false });
  });

  // Espelha automaticamente na Kick todos os canais que o usuário já segue na Twitch e que existem na Kick
  app.post('/api/kick/follows/sync-from-twitch', async (req, res) => {
    try {
      const twitchToken =
        (await resolveActiveTwitchToken(req, res)) || String(req.body?.twitchToken || '').trim();
      if (!twitchToken) {
        return res.status(401).json({ error: 'Conecte sua conta da Twitch primeiro para espelhar os canais.' });
      }

      const userRes = await fetchImpl('https://api.twitch.tv/helix/users', {
        headers: {
          'Client-ID': CLIENT_ID,
          Authorization: `Bearer ${twitchToken}`
        }
      });
      if (!userRes.ok) {
        return res.status(401).json({ error: 'Sessão da Twitch expirada. Reconecte sua conta Twitch.' });
      }
      const userData = await userRes.json();
      const twitchUser = userData.data?.[0];
      if (!twitchUser?.id) {
        return res.status(400).json({ error: 'Usuário da Twitch não encontrado.' });
      }

      const followedLogins = [];
      let afterCursor = '';
      for (let page = 0; page < 3; page += 1) {
        const qs = new URLSearchParams({
          user_id: String(twitchUser.id),
          first: '100'
        });
        if (afterCursor) qs.set('after', afterCursor);

        const fRes = await fetchImpl(`https://api.twitch.tv/helix/channels/followed?${qs.toString()}`, {
          headers: {
            'Client-ID': CLIENT_ID,
            Authorization: `Bearer ${twitchToken}`
          }
        });
        if (!fRes.ok) break;
        const fData = await fRes.json();
        for (const item of fData.data || []) {
          if (item.broadcaster_login) {
            followedLogins.push(String(item.broadcaster_login).toLowerCase());
          }
        }
        afterCursor = fData.pagination?.cursor || '';
        if (!afterCursor) break;
      }

      if (followedLogins.length === 0) {
        return res.json({ ok: true, checkedCount: 0, matchedCount: 0, addedCount: 0 });
      }

      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);

      let matchedRecords = [];
      const authExec = await withKickOfficialAuth(sid, async (token) => {
        const official = await fetchOfficialChannelsBatched(token, followedLogins);
        const uIds = official.map((c) => c.broadcaster_user_id).filter(Boolean);
        const users = uIds.length > 0 ? await fetchOfficialUsersBatched(token, uIds) : [];
        const uMap = new Map(users.map((u) => [u.user_id, u]));
        return official.map((c) => {
          const u = uMap.get(c.broadcaster_user_id);
          return {
            slug: String(c.slug).toLowerCase(),
            name: u?.name || c.slug,
            profile_picture: u?.profile_picture || '',
            broadcaster_user_id: c.broadcaster_user_id || null
          };
        });
      });

      if (authExec.usedAuth && Array.isArray(authExec.result)) {
        matchedRecords = authExec.result;
      } else {
        const probed = await mapWithConcurrency(
          followedLogins.slice(0, 30),
          2,
          (slug) => kickUnofficialApi.getPublicChannel(slug).catch(() => null)
        );
        matchedRecords = probed.filter(Boolean).map((pub) => ({
          slug: pub.slug,
          name: pub.name,
          profile_picture: pub.profile_picture,
          broadcaster_user_id: pub.broadcaster_user_id
        }));
      }

      const { channels, addedCount } = kickSessionStore.addFollowedChannelsBulk(
        ownerKey,
        matchedRecords
      );
      kickSessionStore.setFollowsCookie(res, channels, req);

      return res.json({
        ok: true,
        checkedCount: followedLogins.length,
        matchedCount: matchedRecords.length,
        addedCount,
        totalCount: channels.length
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao espelhar canais da Twitch na Kick.');
    }
  });

  // ==========================================
  // 3. TRANSMISSÕES AO VIVO DA KICK (OFICIAL v1)
  // ==========================================
  app.get('/api/kick/livestreams', async (req, res) => {
    try {
      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);
      const followed = kickSessionStore.listFollowedChannels(ownerKey);
      const followedSlugs = new Set(followed.map((c) => c.slug));

      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
      const sort = req.query.sort === 'started_at' ? 'started_at' : 'viewer_count';
      const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
      const language = req.query.language ? String(req.query.language) : null;
      const followedOnly =
        req.query.followed_only === '1' || req.query.followed_only === 'true';

      if (followedOnly && followed.length === 0) {
        return res.json({
          source: 'followed-only',
          authMode: 'none',
          livestreams: []
        });
      }

      const authExec = await withKickOfficialAuth(sid, async (token) => {
        const followedStreams = [];
        if (followed.length > 0) {
          const officialFollowed = await fetchOfficialChannelsBatched(
            token,
            followed.map((c) => c.slug)
          );
          const fUserIds = officialFollowed.map((c) => c.broadcaster_user_id).filter(Boolean);
          const fUsers = fUserIds.length > 0
            ? await fetchOfficialUsersBatched(token, fUserIds)
            : [];
          const fUserMap = new Map(fUsers.map((u) => [u.user_id, u]));

          for (const ch of officialFollowed) {
            followedStreams.push(
              kickOfficialApi.normalizeChannelToStream(ch, fUserMap.get(ch.broadcaster_user_id), true)
            );
          }
        }

        followedStreams.sort((a, b) => {
          if (a.is_live !== b.is_live) return a.is_live ? -1 : 1;
          return b.viewer_count - a.viewer_count;
        });

        if (followedOnly) {
          return followedStreams.slice(0, limit);
        }

        const generalRaw = await kickOfficialApi.getLivestreams(token, {
          categoryId,
          language,
          limit,
          sort
        });
        const gUserIds = generalRaw.map((s) => s.broadcaster_user_id).filter(Boolean);
        const gUsers = gUserIds.length > 0
          ? await kickOfficialApi.getUsers(token, gUserIds)
          : [];
        const gUserMap = new Map(gUsers.map((u) => [u.user_id, u]));

        const seenSlugs = new Set(followedStreams.map((s) => s.slug));
        const generalStreams = [];
        for (const item of generalRaw) {
          const slug = String(item.slug || '').toLowerCase();
          if (seenSlugs.has(slug)) continue;
          seenSlugs.add(slug);
          generalStreams.push(
            kickOfficialApi.normalizeOfficialLivestream(item, gUserMap, followedSlugs.has(slug))
          );
        }

        return [...followedStreams, ...generalStreams];
      });

      if (authExec.usedAuth) {
        return res.json({
          source: 'official',
          authMode: authExec.mode,
          livestreams: authExec.result
        });
      }

      // Fallback público com concorrência limitada (máx. 2 por vez) quando credenciais oficiais da Kick não estiverem ativas
      const followedChannels = await mapWithConcurrency(
        followed.slice(0, 25),
        2,
        (c) => kickUnofficialApi.getPublicChannel(c.slug).catch(() => null)
      );

      const livestreams = followedChannels
        .filter(Boolean)
        .map((ch) => ({ ...ch.stream, is_followed: true }))
        .sort((a, b) => {
          if (a.is_live !== b.is_live) return a.is_live ? -1 : 1;
          return b.viewer_count - a.viewer_count;
        });

      return res.json({
        source: 'followed-public-fallback',
        authMode: authExec.mode,
        officialAuthRequired: !kickOfficialApi.isConfigured(),
        livestreams
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao buscar transmissões ao vivo da Kick.');
    }
  });

  // ==========================================
  // 4. CLIPES E FEED PERSONALIZADO DA KICK (ISOLADO v1/v2)
  // ==========================================
  async function prioritizeFollowedKickChannels(followed, sid) {
    if (!Array.isArray(followed) || followed.length <= 1) {
      return Array.isArray(followed) ? [...followed] : [];
    }

    const liveSlugs = new Set();
    const activeKickSlugs = new Set();

    try {
      const authExec = await withKickOfficialAuth(sid, async (token) =>
        fetchOfficialChannelsBatched(
          token,
          followed.map((c) => c.slug).filter(Boolean)
        )
      );
      if (authExec.usedAuth && Array.isArray(authExec.result)) {
        for (const ch of authExec.result) {
          const s = String(ch?.slug || '').toLowerCase();
          if (!s) continue;
          if (ch?.stream?.is_live) {
            liveSlugs.add(s);
          }
          if (ch?.stream?.is_live || ch?.stream_title || ch?.category?.name) {
            activeKickSlugs.add(s);
          }
        }
      }
    } catch {
      // fallback para ordenação local por broadcaster_user_id e added_at DESC
    }

    return followed
      .map((ch, idx) => ({ ch, idx }))
      .sort((a, b) => {
        const slugA = String(a.ch.slug || '').toLowerCase();
        const slugB = String(b.ch.slug || '').toLowerCase();

        const liveDiff = Number(liveSlugs.has(slugB)) - Number(liveSlugs.has(slugA));
        if (liveDiff !== 0) return liveDiff;

        const explicitDiff =
          Number(Boolean(b.ch.broadcaster_user_id)) - Number(Boolean(a.ch.broadcaster_user_id));
        if (explicitDiff !== 0) return explicitDiff;

        const activeDiff =
          Number(activeKickSlugs.has(slugB)) - Number(activeKickSlugs.has(slugA));
        if (activeDiff !== 0) return activeDiff;

        const tsA = a.ch.added_at ? new Date(a.ch.added_at).getTime() : 0;
        const tsB = b.ch.added_at ? new Date(b.ch.added_at).getTime() : 0;
        if (!Number.isNaN(tsA) && !Number.isNaN(tsB) && tsB !== tsA) {
          return tsB - tsA;
        }
        return b.idx - a.idx;
      })
      .map((entry) => entry.ch);
  }

  app.get('/api/kick/clips', async (req, res) => {
    try {
      const days = parseInt(req.query.days, 10) || 7;
      const sortBy = req.query.sort || 'velocity';
      const cursor = req.query.cursor || null;

      const data = await kickUnofficialApi.getGeneralClips({ days, sortBy, cursor });
      return res.json({
        platform: 'kick',
        clips: data.clips,
        nextCursor: data.nextCursor
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao buscar clipes gerais da Kick.');
    }
  });

  app.get('/api/kick/feed', async (req, res) => {
    try {
      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);
      const followed = kickSessionStore.listFollowedChannels(ownerKey);

      const days = parseInt(req.query.days, 10) || 7;
      const sortBy = req.query.sort || 'velocity';
      const scope = req.query.scope || 'all';
      const cursor = req.query.cursor || null;

      const clipMap = new Map();
      let nextCursor = null;
      let monitoredChannelsCount = 0;
      let pendingColdChannelsCount = 0;

      if (followed.length > 0 && scope !== 'discover') {
        const feedStartedAt = Date.now();
        const prioritized = (await prioritizeFollowedKickChannels(followed, sid)).slice(0, 100);
        // Inclui todos os canais já em cache (0ms) + até 8 canais frios priorizados (ao vivo primeiro)
        // dentro de um orçamento estrito de 5.5s para evitar timeout 504 na Vercel e K 0 na carga inicial.
        const isThrottled = kickUnofficialApi.requestDelayMs > 0;
        const maxColdFetches = isThrottled ? 8 : prioritized.length;
        const coldBudgetMs = isThrottled ? 5500 : Number.POSITIVE_INFINITY;
        let coldCount = 0;
        const selectedChannels = [];

        for (const ch of prioritized) {
          const isCached = Boolean(
            kickUnofficialApi.hasFreshChannelClipsCache?.(ch.slug, {
              days,
              sortBy
            })
          );
          if (isCached) {
            selectedChannels.push({ channel: ch, isCached: true });
          } else if (coldCount < maxColdFetches) {
            coldCount += 1;
            selectedChannels.push({ channel: ch, isCached: false });
          }
        }
        pendingColdChannelsCount = Math.max(0, prioritized.length - selectedChannels.length);

        let scannedCount = 0;
        const perChannelResults = await mapWithConcurrency(
          selectedChannels,
          2,
          async ({ channel: ch, isCached }, idx) => {
            if (!isCached && Date.now() - feedStartedAt > coldBudgetMs) {
              pendingColdChannelsCount += 1;
              return null;
            }
            scannedCount += 1;
            return kickUnofficialApi
              .getChannelClips(ch.slug, {
                days,
                sortBy,
                singlePage: isThrottled || idx >= 20,
                isolateRateLimit: true
              })
              .catch(() => null);
          }
        );
        monitoredChannelsCount = scannedCount;

        for (const result of perChannelResults) {
          for (const clip of result?.clips || []) {
            if (!clipMap.has(clip.id)) {
              clipMap.set(clip.id, { ...clip, is_followed: true });
            }
          }
        }
      }

      if (scope === 'discover' || (scope === 'all' && clipMap.size < 12)) {
        const general = await kickUnofficialApi.getGeneralClips({ days, sortBy, cursor });
        nextCursor = general.nextCursor;
        const followedSlugs = new Set(followed.map((c) => c.slug));
        for (const clip of general.clips) {
          if (!clipMap.has(clip.id)) {
            clipMap.set(clip.id, {
              ...clip,
              is_followed: followedSlugs.has(String(clip.broadcaster_slug || '').toLowerCase())
            });
          }
        }
      }

      const sortedAllClips = sortClipsUnified(Array.from(clipMap.values()), sortBy);

      // Indexação passiva instantânea de clipes criados pelo próprio usuário logado na Kick
      const activeKickSess = kickSessionStore.getSession(sid);
      if (activeKickSess?.user) {
        const ku = activeKickSess.user;
        const kUid = ku.user_id != null ? String(ku.user_id) : '';
        const kUname = String(ku.username || ku.name || '').trim().toLowerCase();
        const kCompact = kUname.replace(/[\s_-]/g, '');
        const myKickFeedClips = sortedAllClips.filter((c) => {
          if (kUid && c.creator_id && String(c.creator_id) === kUid) return true;
          const cn = String(c.creator_name || '').trim().toLowerCase();
          const cs = String(c.creator_slug || '').trim().toLowerCase();
          if (!cn && !cs) return false;
          if (kUname && (cn === kUname || cs === kUname)) return true;
          return Boolean(
            kCompact &&
              (cn.replace(/[\s_-]/g, '') === kCompact || cs.replace(/[\s_-]/g, '') === kCompact)
          );
        });
        const kOwner = kUid || kUname;
        if (kOwner && myKickFeedClips.length > 0) {
          saveUserAuthoredClips(`kick:${kOwner}`, 'kick', myKickFeedClips);
        }
      }

      const followedClipsTotal = sortedAllClips.filter((c) => Boolean(c.is_followed)).length;
      const clips = sortedAllClips.slice(0, 80);
      return res.json({
        platform: 'kick',
        followedCount: followed.length,
        monitoredChannelsCount,
        pendingColdChannelsCount,
        totalClipsCount: scope === 'followed' ? followedClipsTotal : sortedAllClips.length,
        followedClipsCount: followedClipsTotal,
        clips,
        nextCursor
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao carregar feed da Kick.');
    }
  });

  app.get('/api/kick/clip/:clipId', async (req, res) => {
    try {
      const clip = await kickUnofficialApi.getClipDetail(req.params.clipId);
      if (!clip) {
        return res.status(404).json({ error: 'Clipe não encontrado na Kick.' });
      }
      return res.json({ clip });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao buscar detalhes do clipe da Kick.');
    }
  });

  // ==========================================
  // 5. BUSCA AVULSA DE STREAMER (TWITCH OU KICK)
  // ==========================================
  app.get('/api/clips/:username', async (req, res) => {
    try {
      const { username } = req.params;
      const days = parseInt(req.query.days, 10) || 1;
      const sortBy = req.query.sort || 'views';
      const cursor = req.query.cursor || null;
      const platform = req.query.platform === 'kick' ? 'kick' : 'twitch';

      if (platform === 'kick') {
        const kickData = await kickUnofficialApi.getChannelClips(username, {
          days,
          sortBy,
          cursor
        });
        if (!kickData) {
          return res.status(404).json({ error: 'Streamer não encontrado na Kick.' });
        }
        return res.json({
          platform: 'kick',
          streamer: kickData.streamer,
          totalClipsCount: kickData.clips.length,
          clips: kickData.clips,
          nextCursor: kickData.nextCursor
        });
      }

      const token = await getTwitchAppToken();
      const streamer = await getTwitchBroadcaster(username.trim().toLowerCase(), token);

      if (!streamer) {
        return res.status(404).json({ error: 'Streamer não encontrado na Twitch.' });
      }

      const now = Date.now();
      const startedAtMs = now - days * 24 * 60 * 60 * 1000;
      const startedAt = new Date(startedAtMs).toISOString();
      const clipsUrl = `https://api.twitch.tv/helix/clips?broadcaster_id=${streamer.id}&first=60&started_at=${startedAt}`;
      const clipsResponse = await fetchImpl(clipsUrl, {
        headers: {
          'Client-ID': CLIENT_ID,
          Authorization: `Bearer ${token}`
        }
      });

      const clipsData = await clipsResponse.json();

      const mapped = (clipsData.data || [])
        .filter((clip) => {
          if (!clip?.created_at) return true;
          const ms = new Date(clip.created_at).getTime();
          return Number.isNaN(ms) || ms >= startedAtMs;
        })
        .map((clip) => {
          const createdAt = clip.created_at ? new Date(clip.created_at).getTime() : NaN;
          return {
            id: clip.id,
            platform: 'twitch',
            title: clip.title,
            url: clip.url,
            channel_url: `https://twitch.tv/${streamer.login}`,
            broadcaster_name: streamer.display_name,
            broadcaster_slug: streamer.login,
            broadcaster_avatar: streamer.profile_image_url,
            creator_id: clip.creator_id ? String(clip.creator_id) : null,
            creator_name: clip.creator_name,
            view_count: Number(clip.view_count || 0),
            likes_count: 0,
            thumbnail_url: clip.thumbnail_url,
            duration: clip.duration,
            vod_offset: clip.vod_offset != null ? Number(clip.vod_offset) : null,
            created_at: clip.created_at,
            views_per_hour: computeAccurateViewsPerHour(clip.view_count, createdAt, now)
          };
        });

      const clips = sortClipsUnified(mapped, sortBy);

      return res.json({
        platform: 'twitch',
        streamer: {
          display_name: streamer.display_name,
          slug: streamer.login,
          profile_image_url: streamer.profile_image_url
        },
        totalClipsCount: clips.length,
        clips
      });
    } catch (error) {
      return handleRouteError(res, error, 'Erro interno ao buscar clipes.');
    }
  });

  // ==========================================
  // 5.1 MEUS CLIPES (OTIMIZADO: CACHE PERSISTENTE + COLHEITA EM MEMÓRIA + LOTES PROGRESSIVOS <= 3s)
  // ==========================================
  const usePersistentUserClipsDb = isPostgresConfigured() && !deps.fetchImpl;
  const userAuthoredClipsMem = new Map(); // ownerKey -> Map<clipId, clip>
  const myClipsIdentityPlanCache = new Map(); // planKey -> { expiresAt, data }
  const twitchBroadcasterAvatarCache = new Map(); // broadcasterId -> { expiresAt, avatar }

  function saveUserAuthoredClips(ownerKey, platform, clipsList) {
    if (!ownerKey || !Array.isArray(clipsList) || clipsList.length === 0) return;
    let bucket = userAuthoredClipsMem.get(ownerKey);
    if (!bucket) {
      bucket = new Map();
      userAuthoredClipsMem.set(ownerKey, bucket);
    }
    const freshToPersist = [];
    for (const clip of clipsList) {
      if (!clip?.id) continue;
      const cleanClip = { ...clip, platform };
      bucket.set(String(clip.id), cleanClip);
      freshToPersist.push(cleanClip);
    }

    if (usePersistentUserClipsDb && freshToPersist.length > 0) {
      (async () => {
        for (const clip of freshToPersist) {
          const createdIso =
            clip.created_at && !Number.isNaN(new Date(clip.created_at).getTime())
              ? new Date(clip.created_at).toISOString()
              : null;
          await dbQuery(
            `INSERT INTO user_authored_clips (
               owner_key, platform, clip_id, broadcaster_slug, clip_created_at, view_count, clip_json, updated_at
             )
             VALUES ($1, $2, $3, $4, $5::timestamptz, $6, $7::jsonb, NOW())
             ON CONFLICT (owner_key, platform, clip_id) DO UPDATE SET
               broadcaster_slug = EXCLUDED.broadcaster_slug,
               view_count = GREATEST(user_authored_clips.view_count, EXCLUDED.view_count),
               clip_json = EXCLUDED.clip_json,
               updated_at = NOW()`,
            [
              ownerKey,
              platform,
              String(clip.id),
              String(clip.broadcaster_slug || clip.broadcaster_name || '').toLowerCase(),
              createdIso,
              Math.max(0, Number(clip.view_count) || 0),
              JSON.stringify(clip)
            ]
          );
        }
      })().catch((err) => {
        console.warn('Aviso ao indexar user_authored_clips no PostgreSQL:', err.message);
      });
    }
  }

  async function loadUserAuthoredClips(ownerKeys) {
    const validKeys = (ownerKeys || []).filter(Boolean);
    if (validKeys.length === 0) return [];

    const outMap = new Map();
    for (const ok of validKeys) {
      const memBucket = userAuthoredClipsMem.get(ok);
      if (memBucket) {
        for (const clip of memBucket.values()) {
          outMap.set(`${clip.platform}:${clip.id}`, clip);
        }
      }
    }

    if (usePersistentUserClipsDb) {
      try {
        const dbRes = await dbQuery(
          `SELECT owner_key, platform, clip_id, clip_json
           FROM user_authored_clips
           WHERE owner_key = ANY($1::text[])
           ORDER BY clip_created_at DESC NULLS LAST
           LIMIT 500`,
          [validKeys]
        );
        for (const row of dbRes.rows || []) {
          const clip =
            typeof row.clip_json === 'string' ? JSON.parse(row.clip_json) : row.clip_json;
          if (clip?.id) {
            const key = `${row.platform}:${clip.id}`;
            if (!outMap.has(key)) {
              outMap.set(key, clip);
            }
            let bucket = userAuthoredClipsMem.get(row.owner_key);
            if (!bucket) {
              bucket = new Map();
              userAuthoredClipsMem.set(row.owner_key, bucket);
            }
            bucket.set(String(clip.id), clip);
          }
        }
      } catch (err) {
        console.warn('Aviso ao ler user_authored_clips do PostgreSQL:', err.message);
      }
    }

    return Array.from(outMap.values());
  }

  app.get('/api/my-clips', async (req, res) => {
    try {
      const requestStartedAt = Date.now();
      const sid = kickSessionStore.ensureSid(req, res);
      const ownerKey = kickSessionStore.getOwnerKey(sid);
      const requestedPlatform =
        req.query.platform === 'twitch' || req.query.platform === 'kick'
          ? req.query.platform
          : 'all';
      const sortBy =
        req.query.sort === 'views' || req.query.sort === 'velocity' || req.query.sort === 'date'
          ? req.query.sort
          : 'date';
      const rawDays = String(req.query.days || 'all').trim().toLowerCase();
      const daysNum = rawDays === 'all' ? null : Math.max(1, parseInt(rawDays, 10) || 90);
      const specificChannel = String(req.query.channel || '')
        .trim()
        .toLowerCase()
        .replace(/^@/, '');
      const manualKickUser = String(req.query.kick_user || '')
        .trim()
        .replace(/^@/, '');
      const manualTwitchUser = String(req.query.twitch_user || '')
        .trim()
        .toLowerCase()
        .replace(/^@/, '');
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const twOffset = Math.max(0, parseInt(String(req.query.tw_offset || '0'), 10) || 0);
      const kkOffset = Math.max(0, parseInt(String(req.query.kk_offset || '0'), 10) || 0);
      const isThrottled = kickUnofficialApi.requestDelayMs > 0;

      // 1. Resolver identidades e listas de canais (em paralelo + cache de 3 min para lotes subsequentes)
      let twitchIdentity = null;
      let twitchAuthToken = '';
      let twitchFollowedTargets = [];
      let kickIdentity = null;
      let prioritizedKickSlugs = [];

      const resolveTwitchPlan = async () => {
        if (requestedPlatform !== 'all' && requestedPlatform !== 'twitch') return;
        const userToken = await resolveActiveTwitchToken(req, res);
        const twPlanKey = `tw-plan:${sid}:${userToken ? userToken.slice(-12) : 'none'}:${manualTwitchUser}`;
        const cachedPlan = !forceRefresh ? myClipsIdentityPlanCache.get(twPlanKey) : null;
        if (cachedPlan && Date.now() < cachedPlan.expiresAt) {
          twitchIdentity = cachedPlan.data.twitchIdentity;
          twitchAuthToken = cachedPlan.data.twitchAuthToken;
          twitchFollowedTargets = cachedPlan.data.twitchFollowedTargets;
          return;
        }

        let followedRaw = [];
        if (userToken && CLIENT_ID) {
          try {
            const uRes = await fetchImpl('https://api.twitch.tv/helix/users', {
              headers: {
                'Client-ID': CLIENT_ID,
                Authorization: `Bearer ${userToken}`
              }
            });
            if (uRes.ok) {
              const uData = await uRes.json();
              const u = uData?.data?.[0];
              if (u) {
                twitchAuthToken = userToken;
                twitchIdentity = {
                  connected: true,
                  id: String(u.id),
                  login: String(u.login || '').toLowerCase(),
                  display_name: u.display_name || u.login,
                  avatar: u.profile_image_url || ''
                };
                if (u.profile_image_url) {
                  twitchBroadcasterAvatarCache.set(String(u.id), {
                    expiresAt: Date.now() + 30 * 60 * 1000,
                    avatar: u.profile_image_url
                  });
                }

                if (!specificChannel) {
                  let afterCursor = null;
                  for (let p = 0; p < 2; p += 1) {
                    const fUrl = `https://api.twitch.tv/helix/channels/followed?user_id=${encodeURIComponent(u.id)}&first=100${afterCursor ? `&after=${encodeURIComponent(afterCursor)}` : ''}`;
                    const fRes = await fetchImpl(fUrl, {
                      headers: {
                        'Client-ID': CLIENT_ID,
                        Authorization: `Bearer ${userToken}`
                      }
                    });
                    if (!fRes.ok) break;
                    const fData = await fRes.json();
                    const chunk = Array.isArray(fData?.data) ? fData.data : [];
                    followedRaw = followedRaw.concat(chunk);
                    afterCursor = fData?.pagination?.cursor || null;
                    if (!afterCursor || chunk.length < 100) break;
                  }
                }
              }
            }
          } catch {
            // fallback para token de app caso informado twitch_user manual
          }
        }

        if (!twitchIdentity && manualTwitchUser && CLIENT_ID && CLIENT_SECRET) {
          try {
            const appToken = await getTwitchAppToken();
            const found = await getTwitchBroadcaster(manualTwitchUser, appToken);
            if (found) {
              twitchAuthToken = appToken;
              twitchIdentity = {
                connected: false,
                id: String(found.id),
                login: String(found.login || '').toLowerCase(),
                display_name: found.display_name || found.login,
                avatar: found.profile_image_url || ''
              };
            }
          } catch {
            // ignore
          }
        }

        if (twitchIdentity && !specificChannel) {
          // Prioriza canais AO VIVO na Twitch no início da fila (1 chamada leve quando houver >= 20 seguidos)
          const liveViewersById = new Map();
          if (isThrottled && followedRaw.length >= 20 && twitchAuthToken) {
            try {
              const sQuery = followedRaw
                .slice(0, 100)
                .map((c) => `user_id=${encodeURIComponent(c.broadcaster_id)}`)
                .join('&');
              const sRes = await fetchImpl(`https://api.twitch.tv/helix/streams?${sQuery}`, {
                headers: {
                  'Client-ID': CLIENT_ID,
                  Authorization: `Bearer ${twitchAuthToken}`
                }
              });
              if (sRes.ok) {
                const sData = await sRes.json();
                for (const st of sData?.data || []) {
                  liveViewersById.set(String(st.user_id), Number(st.viewer_count || 1));
                }
              }
            } catch {
              // ignore live prioritization error
            }
          }

          const seenIds = new Set([String(twitchIdentity.id)]);
          const orderedTargets = [
            {
              id: String(twitchIdentity.id),
              login: twitchIdentity.login,
              name: twitchIdentity.display_name,
              avatar: twitchIdentity.avatar || '',
              isOwn: true,
              liveViewers: 9999999
            }
          ];

          const sortedFollowed = [...followedRaw].sort((a, b) => {
            const va = liveViewersById.get(String(a.broadcaster_id)) || 0;
            const vb = liveViewersById.get(String(b.broadcaster_id)) || 0;
            return vb - va;
          });

          for (const ch of sortedFollowed) {
            const bid = String(ch.broadcaster_id);
            if (!seenIds.has(bid)) {
              seenIds.add(bid);
              orderedTargets.push({
                id: bid,
                login: ch.broadcaster_login,
                name: ch.broadcaster_name,
                avatar: '',
                isOwn: false,
                liveViewers: liveViewersById.get(bid) || 0
              });
            }
          }
          twitchFollowedTargets = orderedTargets;
        }

        if (twitchIdentity) {
          myClipsIdentityPlanCache.set(twPlanKey, {
            expiresAt: Date.now() + 3 * 60 * 1000,
            data: { twitchIdentity, twitchAuthToken, twitchFollowedTargets }
          });
        }
      };

      const resolveKickPlan = async () => {
        if (requestedPlatform !== 'all' && requestedPlatform !== 'kick') return;
        const kickSess = kickSessionStore.getSession(sid);
        const followedKick = kickSessionStore.listFollowedChannels(ownerKey);
        const kkPlanKey = `kk-plan:${ownerKey}:${kickSess?.user?.user_id || 'anon'}:${manualKickUser}:${followedKick.length}`;
        const cachedPlan = !forceRefresh ? myClipsIdentityPlanCache.get(kkPlanKey) : null;
        if (cachedPlan && Date.now() < cachedPlan.expiresAt) {
          kickIdentity = cachedPlan.data.kickIdentity;
          prioritizedKickSlugs = cachedPlan.data.prioritizedKickSlugs;
          return;
        }

        if (
          kickSess?.user &&
          (kickSess.user.username || kickSess.user.name || kickSess.user.user_id)
        ) {
          const uname = String(kickSess.user.username || kickSess.user.name || '').trim();
          let resolvedSlug = uname.toLowerCase().replace(/[\s_]+/g, '-');

          // Verifica se o próprio canal já está em kick_follows antes de gastar 1 roundtrip OAuth
          const matchedOwnFollow =
            kickSess.user.user_id != null
              ? followedKick.find(
                  (f) =>
                    f.broadcaster_user_id != null &&
                    String(f.broadcaster_user_id) === String(kickSess.user.user_id)
                )
              : null;

          if (matchedOwnFollow?.slug) {
            resolvedSlug = String(matchedOwnFollow.slug).toLowerCase();
          } else if (kickSess.user.user_id != null && kickOfficialApi.isConfigured()) {
            try {
              const chLookup = await withKickOfficialAuth(sid, async (token) =>
                kickOfficialApi.getChannels(token, {
                  broadcasterUserIds: [kickSess.user.user_id]
                })
              );
              const ownCh = chLookup?.usedAuth ? chLookup.result?.[0] : null;
              if (ownCh?.slug) {
                resolvedSlug = String(ownCh.slug).toLowerCase();
              }
            } catch {
              // fallback para slug derivado do username
            }
          }

          kickIdentity = {
            connected: true,
            user_id: kickSess.user.user_id != null ? String(kickSess.user.user_id) : null,
            username: uname.toLowerCase(),
            slug: resolvedSlug,
            display_name: kickSess.user.name || uname,
            avatar: kickSess.user.profile_picture || ''
          };
        } else if (manualKickUser) {
          const pub = await kickUnofficialApi.getPublicChannel(manualKickUser).catch(() => null);
          kickIdentity = {
            connected: false,
            user_id: pub?.broadcaster_user_id != null ? String(pub.broadcaster_user_id) : null,
            username: (pub?.slug || manualKickUser).toLowerCase(),
            slug: (pub?.slug || manualKickUser).toLowerCase().replace(/[\s_]+/g, '-'),
            display_name: pub?.name || manualKickUser,
            avatar: pub?.profile_picture || ''
          };
        }

        if (kickIdentity && !specificChannel) {
          const slugs = [];
          const seen = new Set();
          const pushSlug = (s) => {
            const clean = String(s || '')
              .trim()
              .toLowerCase()
              .replace(/^@/, '');
            if (clean && !seen.has(clean)) {
              seen.add(clean);
              slugs.push(clean);
            }
          };

          if (kickIdentity.slug) pushSlug(kickIdentity.slug);
          if (kickIdentity.username) pushSlug(kickIdentity.username);
          const prioritizedFollowed = await prioritizeFollowedKickChannels(followedKick, sid);
          for (const ch of prioritizedFollowed) {
            pushSlug(ch.slug);
          }
          prioritizedKickSlugs = slugs;
        }

        if (kickIdentity) {
          myClipsIdentityPlanCache.set(kkPlanKey, {
            expiresAt: Date.now() + 3 * 60 * 1000,
            data: { kickIdentity, prioritizedKickSlugs }
          });
        }
      };

      await Promise.all([resolveTwitchPlan(), resolveKickPlan()]);

      const collectedMap = new Map();
      let scannedTwitchChannels = 0;
      let scannedKickChannels = 0;
      let totalTwitchChannels = 0;
      let totalKickChannels = 0;
      let nextTwitchOffset = null;
      let nextKickOffset = null;

      const now = Date.now();
      const startedAtIso = daysNum
        ? new Date(now - daysNum * 24 * 60 * 60 * 1000).toISOString()
        : null;
      const recent30dIso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
      const cutoffMs = daysNum ? now - daysNum * 24 * 60 * 60 * 1000 : null;

      const twitchOwnerStorageKey = twitchIdentity
        ? `twitch:${twitchIdentity.id || twitchIdentity.login}`
        : null;
      const kickOwnerStorageKey = kickIdentity
        ? `kick:${kickIdentity.user_id || kickIdentity.slug || kickIdentity.username}`
        : null;

      // 2. Carregamento instantâneo (< 40ms) dos clipes já indexados em banco/memória
      const indexedClips = await loadUserAuthoredClips([
        requestedPlatform === 'all' || requestedPlatform === 'twitch'
          ? twitchOwnerStorageKey
          : null,
        requestedPlatform === 'all' || requestedPlatform === 'kick' ? kickOwnerStorageKey : null
      ]);

      for (const cachedClip of indexedClips) {
        if (!cachedClip?.id) continue;
        if (specificChannel) {
          const bSlug = String(
            cachedClip.broadcaster_slug || cachedClip.broadcaster_name || ''
          ).toLowerCase();
          if (bSlug !== specificChannel) continue;
        }
        if (cutoffMs && cachedClip.created_at) {
          const ts = new Date(cachedClip.created_at).getTime();
          if (!Number.isNaN(ts) && ts < cutoffMs) continue;
        }
        const createdMs = cachedClip.created_at ? new Date(cachedClip.created_at).getTime() : NaN;
        collectedMap.set(`${cachedClip.platform}:${cachedClip.id}`, {
          ...cachedClip,
          views_per_hour: computeAccurateViewsPerHour(cachedClip.view_count, createdMs, now)
        });
      }

      // 3. Varredura rápida da Twitch (alta concorrência + hidratação lazy de avatares + janela recente em canais gigantes)
      const scanTwitchTask = async () => {
        if (!twitchIdentity || !CLIENT_ID) return;
        const tokenToUse = twitchAuthToken || (await getTwitchAppToken());
        let allTargets = [];

        if (specificChannel) {
          const targetStreamer = await getTwitchBroadcaster(specificChannel, tokenToUse);
          if (targetStreamer) {
            allTargets = [
              {
                id: String(targetStreamer.id),
                login: targetStreamer.login,
                name: targetStreamer.display_name,
                avatar: targetStreamer.profile_image_url || ''
              }
            ];
          }
        } else {
          allTargets = twitchFollowedTargets;
        }

        totalTwitchChannels = allTargets.length;
        if (allTargets.length === 0 || twOffset >= allTargets.length) {
          scannedTwitchChannels = allTargets.length;
          nextTwitchOffset = null;
          return;
        }

        const twitchBatchLimit =
          specificChannel || !isThrottled ? allTargets.length : 55;
        const sliceEnd = Math.min(allTargets.length, twOffset + twitchBatchLimit);
        const batchTargets = allTargets.slice(twOffset, sliceEnd);
        scannedTwitchChannels = sliceEnd;
        nextTwitchOffset = sliceEnd < allTargets.length ? sliceEnd : null;

        const maxPagesPerChannel = specificChannel ? 5 : 1;
        const twId = String(twitchIdentity.id);
        const twLogin = twitchIdentity.login.toLowerCase();
        const twDisplay = String(twitchIdentity.display_name || '').toLowerCase();

        const isCreatedByTwitchUser = (rawClip) => {
          if (rawClip.creator_id && String(rawClip.creator_id) === twId) return true;
          const cName = String(rawClip.creator_name || '').trim().toLowerCase();
          if (!cName) return false;
          return cName === twLogin || (twDisplay && cName === twDisplay);
        };

        const newlyFoundTwitch = [];
        const channelsWithMatches = new Map();

        const ingestTwitchClips = (items, channel) => {
          for (const clip of items) {
            if (!isCreatedByTwitchUser(clip)) continue;
            const key = `twitch:${clip.id}`;
            const createdMs = clip.created_at ? new Date(clip.created_at).getTime() : NaN;
            if (cutoffMs && !Number.isNaN(createdMs) && createdMs < cutoffMs) continue;

            const cachedAvatarEntry = twitchBroadcasterAvatarCache.get(channel.id);
            const resolvedAvatar =
              channel.avatar ||
              (cachedAvatarEntry && Date.now() < cachedAvatarEntry.expiresAt
                ? cachedAvatarEntry.avatar
                : '');

            const normalized = {
              id: clip.id,
              platform: 'twitch',
              title: clip.title,
              url: clip.url,
              channel_url: `https://twitch.tv/${channel.login}`,
              broadcaster_name: clip.broadcaster_name || channel.name,
              broadcaster_slug: channel.login,
              broadcaster_avatar: resolvedAvatar,
              creator_id: clip.creator_id ? String(clip.creator_id) : twId,
              creator_name: clip.creator_name,
              view_count: Number(clip.view_count || 0),
              likes_count: 0,
              thumbnail_url: clip.thumbnail_url,
              duration: Number(clip.duration || 0),
              vod_offset: clip.vod_offset != null ? Number(clip.vod_offset) : null,
              created_at: clip.created_at,
              views_per_hour: computeAccurateViewsPerHour(clip.view_count, createdMs, now)
            };

            collectedMap.set(key, normalized);
            newlyFoundTwitch.push({ clip: normalized, channelId: channel.id });
            if (!resolvedAvatar) {
              channelsWithMatches.set(channel.id, channel);
            }
          }
        };

        await mapWithConcurrency(batchTargets, 18, async (channel) => {
          let cursor = null;
          let hitFullTop100WithoutDate = false;

          for (let page = 0; page < maxPagesPerChannel; page += 1) {
            const params = new URLSearchParams({
              broadcaster_id: channel.id,
              first: '100'
            });
            if (startedAtIso) params.set('started_at', startedAtIso);
            if (cursor) params.set('after', cursor);

            try {
              const r = await fetchImpl(
                `https://api.twitch.tv/helix/clips?${params.toString()}`,
                {
                  headers: {
                    'Client-ID': CLIENT_ID,
                    Authorization: `Bearer ${tokenToUse}`
                  }
                }
              );
              if (!r.ok) break;
              const d = await r.json();
              const items = Array.isArray(d?.data) ? d.data : [];
              ingestTwitchClips(items, channel);

              if (page === 0 && !startedAtIso && items.length >= 100) {
                hitFullTop100WithoutDate = true;
              }

              cursor = d?.pagination?.cursor || null;
              if (!cursor || items.length < 100) break;
            } catch {
              break;
            }
          }

          // Em canais grandes (>= 100 clipes históricos) quando days=all, a Twitch Helix retorna apenas o Top 100
          // histórico por views — fazemos uma busca extra nos últimos 30 dias para achar clipes recentes com poucas views!
          if (hitFullTop100WithoutDate && isThrottled) {
            try {
              const recentParams = new URLSearchParams({
                broadcaster_id: channel.id,
                first: '100',
                started_at: recent30dIso
              });
              const rRecent = await fetchImpl(
                `https://api.twitch.tv/helix/clips?${recentParams.toString()}`,
                {
                  headers: {
                    'Client-ID': CLIENT_ID,
                    Authorization: `Bearer ${tokenToUse}`
                  }
                }
              );
              if (rRecent.ok) {
                const dRecent = await rRecent.json();
                ingestTwitchClips(Array.isArray(dRecent?.data) ? dRecent.data : [], channel);
              }
            } catch {
              // ignore recent window error
            }
          }
        });

        // Hidratação lazy de avatares SOMENTE para os canais onde o usuário realmente possui clipes
        const missingIds = Array.from(channelsWithMatches.keys());
        if (missingIds.length > 0) {
          for (let i = 0; i < missingIds.length; i += 100) {
            const chunk = missingIds.slice(i, i + 100);
            try {
              const q = chunk.map((id) => `id=${encodeURIComponent(id)}`).join('&');
              const pRes = await fetchImpl(`https://api.twitch.tv/helix/users?${q}`, {
                headers: {
                  'Client-ID': CLIENT_ID,
                  Authorization: `Bearer ${tokenToUse}`
                }
              });
              if (pRes.ok) {
                const pData = await pRes.json();
                const avatarById = new Map(
                  (pData?.data || []).map((u) => [String(u.id), u.profile_image_url || ''])
                );
                for (const [bid, avatar] of avatarById.entries()) {
                  twitchBroadcasterAvatarCache.set(bid, {
                    expiresAt: Date.now() + 30 * 60 * 1000,
                    avatar
                  });
                }
                for (const item of newlyFoundTwitch) {
                  if (!item.clip.broadcaster_avatar && avatarById.has(item.channelId)) {
                    item.clip.broadcaster_avatar = avatarById.get(item.channelId);
                  }
                }
              }
            } catch {
              // ignore avatar hydration error
            }
          }
        }

        if (twitchOwnerStorageKey && newlyFoundTwitch.length > 0) {
          saveUserAuthoredClips(
            twitchOwnerStorageKey,
            'twitch',
            newlyFoundTwitch.map((x) => x.clip)
          );
        }
      };

      // 4. Varredura rápida da Kick (colheita 0ms de cache + orçamento estrito <= 2.8s por lote)
      const scanKickTask = async () => {
        if (!kickIdentity) return;

        const kickSlugs = specificChannel ? [specificChannel] : prioritizedKickSlugs;
        totalKickChannels = kickSlugs.length;

        const kickDaysArg = daysNum || 3650;
        const kickUserId = kickIdentity.user_id ? String(kickIdentity.user_id) : null;
        const kickUname = String(kickIdentity.username || '').toLowerCase();
        const kickSlug = String(kickIdentity.slug || '').toLowerCase();
        const kickDisplay = String(kickIdentity.display_name || '').toLowerCase();
        const kickUnameCompact = kickUname.replace(/[\s_-]/g, '');

        const isCreatedByKickUser = (clip) => {
          if (kickUserId && clip.creator_id && String(clip.creator_id) === kickUserId) {
            return true;
          }
          const cName = String(clip.creator_name || '').trim().toLowerCase();
          const cSlug = String(clip.creator_slug || '').trim().toLowerCase();
          if (!cName && !cSlug) return false;
          if (kickUname && (cName === kickUname || cSlug === kickUname)) return true;
          if (kickSlug && (cName === kickSlug || cSlug === kickSlug)) return true;
          if (kickDisplay && (cName === kickDisplay || cSlug === kickDisplay)) return true;
          if (
            kickUnameCompact &&
            (cName.replace(/[\s_-]/g, '') === kickUnameCompact ||
              cSlug.replace(/[\s_-]/g, '') === kickUnameCompact)
          ) {
            return true;
          }
          return false;
        };

        const newlyFoundKick = [];
        const collectMatchingClips = (list) => {
          for (const clip of list || []) {
            if (!isCreatedByKickUser(clip)) continue;
            if (specificChannel) {
              const bSlug = String(
                clip.broadcaster_slug || clip.broadcaster_name || ''
              ).toLowerCase();
              if (bSlug !== specificChannel) continue;
            }
            if (cutoffMs && clip.created_at) {
              const ts = new Date(clip.created_at).getTime();
              if (!Number.isNaN(ts) && ts < cutoffMs) continue;
            }
            const key = `kick:${clip.id}`;
            collectedMap.set(key, clip);
            newlyFoundKick.push(clip);
          }
        };

        // 4a. Colheita instantânea (0ms) de todos os clipes já em memória no KickUnofficialApi
        if (typeof kickUnofficialApi.harvestCachedClips === 'function') {
          collectMatchingClips(kickUnofficialApi.harvestCachedClips());
        }

        if (kickSlugs.length === 0 || kkOffset >= kickSlugs.length) {
          scannedKickChannels = kickSlugs.length;
          nextKickOffset = null;
          if (kickOwnerStorageKey && newlyFoundKick.length > 0) {
            saveUserAuthoredClips(kickOwnerStorageKey, 'kick', newlyFoundKick);
          }
          return;
        }

        // 4b. Em produção (isThrottled), processa todos os canais em cache (0ms) + até 4 canais frios por lote
        // dentro de um orçamento máximo de 2.8s para retorno imediato sem timeout; o cliente avança kk_offset em 2º plano.
        const maxColdPerBatch = specificChannel || !isThrottled ? kickSlugs.length : 4;
        const maxDatePages = specificChannel ? 8 : isThrottled ? 2 : 4;
        const kickTimeBudgetMs = specificChannel ? 8500 : isThrottled ? 2800 : Number.POSITIVE_INFINITY;

        let coldSelected = 0;
        let cursorIdx = kkOffset;
        const batchEntries = [];

        while (cursorIdx < kickSlugs.length) {
          const slug = kickSlugs[cursorIdx];
          const isCached = Boolean(
            kickUnofficialApi.hasFreshChannelClipsCache?.(slug, {
              days: kickDaysArg,
              sortBy: 'date'
            })
          );
          if (isCached) {
            batchEntries.push({ slug, idx: cursorIdx, isCached: true });
            cursorIdx += 1;
          } else if (coldSelected < maxColdPerBatch) {
            coldSelected += 1;
            batchEntries.push({ slug, idx: cursorIdx, isCached: false });
            cursorIdx += 1;
          } else {
            break;
          }
        }

        let earliestDeferredIdx = null;

        await mapWithConcurrency(batchEntries, 2, async (entry) => {
          if (!entry.isCached && Date.now() - requestStartedAt > kickTimeBudgetMs) {
            if (earliestDeferredIdx === null || entry.idx < earliestDeferredIdx) {
              earliestDeferredIdx = entry.idx;
            }
            return;
          }

          let cursor = null;
          let firstPageFull = false;

          for (let page = 0; page < maxDatePages; page += 1) {
            if (page > 0 && !entry.isCached && Date.now() - requestStartedAt > kickTimeBudgetMs + 900) {
              break;
            }
            try {
              const resPage = await kickUnofficialApi.getChannelClips(entry.slug, {
                days: kickDaysArg,
                sortBy: 'date',
                cursor,
                singlePage: true,
                isolateRateLimit: true
              });
              if (!resPage || resPage.rateLimited) break;

              const pageClips = resPage.clips || [];
              collectMatchingClips(pageClips);

              if (page === 0 && pageClips.length >= 20) {
                firstPageFull = true;
              }

              if (cutoffMs && pageClips.length > 0) {
                const lastClip = pageClips[pageClips.length - 1];
                const lastTs = lastClip?.created_at
                  ? new Date(lastClip.created_at).getTime()
                  : NaN;
                if (!Number.isNaN(lastTs) && lastTs < cutoffMs) {
                  break;
                }
              }

              cursor = resPage.nextCursor || null;
              if (!cursor || pageClips.length < 20) break;
            } catch {
              break;
            }
          }

          // Verifica também os mais vistos apenas se ainda houver folga no orçamento de tempo
          if (
            firstPageFull &&
            (!isThrottled || specificChannel || Date.now() - requestStartedAt < kickTimeBudgetMs - 700)
          ) {
            try {
              const topViewsPage = await kickUnofficialApi.getChannelClips(entry.slug, {
                days: kickDaysArg,
                sortBy: 'views',
                singlePage: true,
                isolateRateLimit: true
              });
              if (topViewsPage?.clips) {
                collectMatchingClips(topViewsPage.clips);
              }
            } catch {
              // ignore top views scan error
            }
          }
        });

        const effectiveNextIdx =
          earliestDeferredIdx !== null ? earliestDeferredIdx : cursorIdx;
        scannedKickChannels = effectiveNextIdx;
        nextKickOffset = effectiveNextIdx < kickSlugs.length ? effectiveNextIdx : null;

        if (kickOwnerStorageKey && newlyFoundKick.length > 0) {
          saveUserAuthoredClips(kickOwnerStorageKey, 'kick', newlyFoundKick);
        }
      };

      await Promise.all([scanTwitchTask(), scanKickTask()]);

      const clips = sortClipsUnified(Array.from(collectedMap.values()), sortBy);
      const scanComplete = nextTwitchOffset === null && nextKickOffset === null;

      return res.json({
        clips,
        identities: {
          twitch: twitchIdentity,
          kick: kickIdentity
        },
        scannedChannels: {
          twitch: scannedTwitchChannels,
          kick: scannedKickChannels
        },
        totalChannels: {
          twitch: totalTwitchChannels,
          kick: totalKickChannels
        },
        scanProgress: {
          complete: scanComplete,
          nextTwitchOffset,
          nextKickOffset
        }
      });
    } catch (err) {
      return handleRouteError(res, err, 'Erro ao buscar os clipes criados por você.');
    }
  });

  // ==========================================
  // 6. EXTRAÇÃO MP4, DOWNLOAD E STREAM PROXY (TWITCH + KICK)
  // ==========================================
  const twitchBlobUrlCache = new Map();

  async function ensureTwitchBlobUrl(slug, sourceUrl) {
    if (!process.env.VERCEL || !isBlobStorageAvailable()) return null;
    const safeId = sanitizeSlugForFilename(slug);
    const cached = twitchBlobUrlCache.get(safeId);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
      return cached.url;
    }

    const uploaded = await safePutBlob(
      `clips-cache/twitch-${safeId}.mp4`,
      async () => {
        const resp = await fetchImpl(sourceUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Referer: 'https://clips.twitch.tv/',
            Origin: 'https://clips.twitch.tv'
          }
        });
        if (!resp.ok || !resp.body) return null;
        return Readable.fromWeb(resp.body);
      },
      { contentType: 'video/mp4' }
    );

    if (!uploaded?.url) return null;
    twitchBlobUrlCache.set(safeId, { url: uploaded.url, ts: Date.now() });
    return uploaded.url;
  }

  app.get('/api/clip-mp4/:slug', async (req, res) => {
    try {
      const slug = req.params.slug;
      const platform = detectPlatform(slug, req.query.platform);
      const mediaUrlHint = sanitizeKickCdnMediaUrl(req.query.media_url);

      if (platform === 'kick') {
        if (process.env.VERCEL && isBlobStorageAvailable()) {
          const blobUrl = await kickMediaService.ensureBlobMp4Url(slug, mediaUrlHint);
          if (blobUrl) {
            return res.json({ mp4_url: blobUrl, quality: 'source' });
          }
        }

        const mp4Path = await kickMediaService.ensureMp4File(slug, mediaUrlHint);
        if (!mp4Path) {
          return res.status(404).json({ error: 'Não foi possível localizar o vídeo deste clipe na Kick.' });
        }
        const mediaParam = mediaUrlHint ? `&media_url=${encodeURIComponent(mediaUrlHint)}` : '';
        return res.json({
          mp4_url: `/api/download-mp4/${encodeURIComponent(slug)}?platform=kick${mediaParam}`,
          quality: 'source'
        });
      }

      const result = await resolveTwitchClipMp4Url(slug);
      if (!result) {
        return res.status(404).json({ error: 'Não foi possível localizar o arquivo MP4 deste clipe.' });
      }
      return res.json({ mp4_url: result.url, quality: result.quality });
    } catch (error) {
      return handleRouteError(res, error, 'Erro ao gerar link de download.');
    }
  });

  app.get('/api/download-mp4/:slug', async (req, res) => {
    try {
      const slug = req.params.slug;
      const platform = detectPlatform(slug, req.query.platform);
      const mediaUrlHint = sanitizeKickCdnMediaUrl(req.query.media_url);
      const filename = `${sanitizeSlugForFilename(slug)}.mp4`;

      if (platform === 'kick') {
        if (process.env.VERCEL && isBlobStorageAvailable()) {
          const blobUrl = await kickMediaService.ensureBlobMp4Url(slug, mediaUrlHint);
          if (blobUrl) {
            return res.redirect(blobUrl);
          }
        }

        const mp4Path = await kickMediaService.ensureMp4File(slug, mediaUrlHint);
        if (!mp4Path) {
          return res.status(404).send('Clipe da Kick não encontrado.');
        }
        return streamLocalMp4WithRange(mp4Path, req, res, filename);
      }

      const result = await resolveTwitchClipMp4Url(slug);
      if (!result) {
        return res.status(404).send('Clipe não encontrado.');
      }
      return res.redirect(result.url);
    } catch (error) {
      console.error('Erro em /api/download-mp4:', error);
      if (!res.headersSent) {
        res.status(500).send('Erro ao baixar MP4.');
      }
    }
  });

  app.get('/api/stream-mp4/:slug', async (req, res) => {
    try {
      const slug = req.params.slug;
      const platform = detectPlatform(slug, req.query.platform);
      const mediaUrlHint = sanitizeKickCdnMediaUrl(req.query.media_url);

      if (platform === 'kick') {
        if (process.env.VERCEL && isBlobStorageAvailable()) {
          const blobUrl = await kickMediaService.ensureBlobMp4Url(slug, mediaUrlHint);
          if (blobUrl) {
            return res.redirect(blobUrl);
          }
        }

        const mp4Path = await kickMediaService.ensureMp4File(slug, mediaUrlHint);
        if (!mp4Path) {
          return res.status(404).send('Clipe da Kick não encontrado.');
        }
        return streamLocalMp4WithRange(mp4Path, req, res);
      }

      const result = await resolveTwitchClipMp4Url(slug);
      if (!result) {
        return res.status(404).send('Clipe não encontrado.');
      }

      if (process.env.VERCEL && isBlobStorageAvailable()) {
        const blobUrl = await ensureTwitchBlobUrl(slug, result.url);
        if (blobUrl) {
          return res.redirect(blobUrl);
        }
      }

      const fetchHeaders = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://clips.twitch.tv/',
        Origin: 'https://clips.twitch.tv'
      };

      if (req.headers.range) {
        fetchHeaders.Range = req.headers.range;
      }

      const videoResponse = await fetchImpl(result.url, { headers: fetchHeaders });

      if (!videoResponse.ok && videoResponse.status !== 206) {
        console.error('CDN Twitch retornou status:', videoResponse.status, result.url);
        return res.status(videoResponse.status).send('CDN recusou o stream.');
      }

      res.status(videoResponse.status);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (videoResponse.headers.get('content-length')) {
        res.setHeader('Content-Length', videoResponse.headers.get('content-length'));
      }
      if (videoResponse.headers.get('content-range')) {
        res.setHeader('Content-Range', videoResponse.headers.get('content-range'));
      }
      res.setHeader('Accept-Ranges', 'bytes');

      Readable.fromWeb(videoResponse.body).pipe(res);
    } catch (error) {
      console.error('Erro no stream proxy:', error);
      if (!res.headersSent) {
        res.status(500).send('Erro ao carregar stream do vídeo.');
      }
    }
  });

  if (nextHandler) {
    app.use((req, res) => nextHandler(req, res));
  }

  return app;
}

if (require.main === module) {
  const next = require(/* turbopackIgnore: true */ 'next');
  const dev = process.env.NODE_ENV === 'development';
  const nextApp = next({ dev, dir: __dirname });
  const nextHandler = nextApp.getRequestHandler();
  const PORT = process.env.PORT || 3000;

  nextApp
    .prepare()
    .then(() => {
      const app = createApp({ nextHandler });
      app.listen(PORT, () => {
        console.log(`Servidor rodando em http://localhost:${PORT} (Next.js ${dev ? 'dev' : 'prod'})`);
      });
    })
    .catch((err) => {
      console.error('Erro ao inicializar Next.js:', err);
      process.exit(1);
    });
}

module.exports = {
  createApp,
  detectPlatform,
  sortClipsUnified,
  computeAccurateViewsPerHour
};
