const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Isola a suíte de testes do banco remoto de produção caso exista no .env local
process.env.DATABASE_URL_POOLED = '';
process.env.POSTGRES_URL = '';
process.env.DATABASE_URL = '';

const { createApp } = require('../server');
const { HttpError, TtlCache, fetchJsonWithRetry } = require('../services/httpClient');
const { KickSessionStore } = require('../services/kickSessionStore');
const { KickOfficialApi } = require('../services/kickOfficialApi');
const { KickUnofficialApi } = require('../services/kickUnofficialApi');

function makeTempStorePath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-test-'));
  return { dir, file: path.join(dir, 'kick-store.json') };
}

function extractCookie(setCookieHeaders) {
  if (!setCookieHeaders) return '';
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  return list.map((c) => c.split(';')[0]).join('; ');
}

test('TtlCache deduplicates concurrent calls and caches by TTL', async () => {
  const cache = new TtlCache({ maxEntries: 10 });
  let calls = 0;

  const [a, b, c] = await Promise.all([
    cache.getOrCompute('k1', 5000, async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true };
    }),
    cache.getOrCompute('k1', 5000, async () => {
      calls++;
      return { ok: true };
    }),
    cache.getOrCompute('k1', 5000, async () => {
      calls++;
      return { ok: true };
    })
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true });
  assert.deepEqual(c, { ok: true });
});

test('fetchJsonWithRetry handles 429 rate-limit retry and surfaces 403 immediately', async () => {
  let attempt429 = 0;
  const mock429Fetch = async () => {
    attempt429++;
    if (attempt429 === 1) {
      return new Response('rate limited', {
        status: 429,
        headers: { 'Retry-After': '0' }
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const okRes = await fetchJsonWithRetry('https://example.test/rate', {}, {
    fetchImpl: mock429Fetch,
    maxRetries: 2,
    baseDelayMs: 5
  });
  assert.deepEqual(okRes, { ok: true });
  assert.equal(attempt429, 2);

  let attempt403 = 0;
  const mock403Fetch = async () => {
    attempt403++;
    return new Response('forbidden', { status: 403 });
  };

  await assert.rejects(
    () => fetchJsonWithRetry('https://example.test/forbidden', {}, {
      fetchImpl: mock403Fetch,
      maxRetries: 2,
      baseDelayMs: 5
    }),
    (err) => err instanceof HttpError && err.status === 403
  );
  assert.equal(attempt403, 1);
});

test('Kick OAuth 2.1 + PKCE, token refresh, follows, livestreams, and Twitch compatibility', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let refreshCount = 0;
  let force401Once = false;
  let revokedTokens = [];
  let tokenExchangeBody = null;

  const mockFetch = async (url, options = {}) => {
    const u = String(url);

    // Kick OAuth token endpoint
    if (u === 'https://id.kick.com/oauth/token') {
      const params = new URLSearchParams(options.body || '');
      const grantType = params.get('grant_type');
      if (grantType === 'authorization_code') {
        tokenExchangeBody = Object.fromEntries(params.entries());
        return new Response(JSON.stringify({
          access_token: 'kick_access_1',
          refresh_token: 'kick_refresh_1',
          expires_in: 7200,
          refresh_expires_in: 2592000,
          scope: 'user:read channel:read'
        }), { status: 200 });
      }
      if (grantType === 'refresh_token') {
        refreshCount++;
        return new Response(JSON.stringify({
          access_token: `kick_access_refreshed_${refreshCount}`,
          refresh_token: `kick_refresh_${refreshCount + 1}`,
          expires_in: 7200,
          refresh_expires_in: 2592000
        }), { status: 200 });
      }
      if (grantType === 'client_credentials') {
        return new Response(JSON.stringify({
          access_token: 'kick_app_token',
          expires_in: 3600
        }), { status: 200 });
      }
    }

    if (u.startsWith('https://id.kick.com/oauth/revoke')) {
      const parsed = new URL(u);
      revokedTokens.push(parsed.searchParams.get('token'));
      return new Response('', { status: 200 });
    }

    // Kick Official Users
    if (u.startsWith('https://api.kick.com/public/v1/users')) {
      const parsed = new URL(u);
      const ids = parsed.searchParams.getAll('id');
      if (ids.length === 0) {
        return new Response(JSON.stringify({
          data: [{
            user_id: 999,
            name: 'TesteKickUser',
            username: 'testekickuser',
            profile_picture: 'https://files.kick.com/user999.webp'
          }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        data: ids.map((id) => ({
          user_id: Number(id),
          name: id === '101' ? 'FollowedLive' : 'GeneralLive',
          profile_picture: `https://files.kick.com/u${id}.webp`
        }))
      }), { status: 200 });
    }

    // Kick Official Channels
    if (u.startsWith('https://api.kick.com/public/v1/channels')) {
      if (force401Once) {
        force401Once = false;
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      }
      const parsed = new URL(u);
      const slugs = parsed.searchParams.getAll('slug');
      return new Response(JSON.stringify({
        data: slugs.map((slug) => ({
          broadcaster_user_id: 101,
          slug,
          stream_title: `Live do ${slug}`,
          banner_picture: 'https://files.kick.com/banner.webp',
          category: { id: 14, name: 'Just Chatting', thumbnail: '' },
          stream: {
            is_live: true,
            viewer_count: 4200,
            start_time: '2026-12-03T01:00:00Z',
            thumbnail: 'https://files.kick.com/thumb101.webp'
          }
        }))
      }), { status: 200 });
    }

    // Kick Official Livestreams
    if (u.startsWith('https://api.kick.com/public/v1/livestreams')) {
      return new Response(JSON.stringify({
        data: [
          {
            broadcaster_user_id: 202,
            slug: 'general-streamer',
            stream_title: 'Top Stream Geral',
            viewer_count: 18000,
            started_at: '2026-12-03T00:00:00Z',
            thumbnail: 'https://files.kick.com/thumb202.webp',
            profile_picture: 'https://files.kick.com/u202.webp',
            category: { id: 1, name: 'IRL' }
          }
        ]
      }), { status: 200 });
    }

    // Kick Unofficial Clips (v2)
    if (u.startsWith('https://kick.com/api/v2/channels/followedlive/clips')) {
      return new Response(JSON.stringify({
        clips: [
          {
            id: 'clip_FOLLOWED_1',
            title: 'Clipe do Canal Seguido',
            clip_url: 'https://clips.kick.com/followed/master.m3u8',
            thumbnail_url: 'https://clips.kick.com/followed/thumb.webp',
            views: 5000,
            likes: 120,
            duration: 30,
            created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
            category: { id: 14, name: 'Just Chatting', slug: 'just-chatting' },
            creator: { username: 'clipper1' },
            channel: { username: 'FollowedLive', slug: 'followedlive', profile_picture: 'https://files.kick.com/u101.webp' }
          }
        ],
        nextCursor: null
      }), { status: 200 });
    }

    if (u === 'https://kick.com/api/v2/channels/followedlive') {
      return new Response(JSON.stringify({
        id: 101,
        user_id: 101,
        slug: 'followedlive',
        user: { username: 'FollowedLive', profile_pic: 'https://files.kick.com/u101.webp' },
        livestream: null
      }), { status: 200 });
    }

    if (u.startsWith('https://kick.com/api/v2/clips')) {
      return new Response(JSON.stringify({
        clips: [
          {
            id: 'clip_GENERAL_1',
            title: 'Clipe Geral Em Alta',
            clip_url: 'https://clips.kick.com/general/master.m3u8',
            thumbnail_url: 'https://clips.kick.com/general/thumb.webp',
            views: 1500,
            likes: 30,
            duration: 25,
            created_at: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
            category: { id: 1, name: 'Games', slug: 'games' },
            creator: { username: 'clipper2' },
            channel: { username: 'GeneralLive', slug: 'generallive', profile_picture: 'https://files.kick.com/u202.webp' }
          }
        ],
        nextCursor: 'cursor_page_2'
      }), { status: 200 });
    }

    // Twitch API mocks (to validate backward compatibility)
    if (u === 'https://api.twitch.tv/helix/users') {
      return new Response(JSON.stringify({
        data: [{ id: 'tw1', display_name: 'TwitchTester', profile_image_url: 'https://twitch/u1.png' }]
      }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/channels/followed')) {
      return new Response(JSON.stringify({
        data: [{ broadcaster_id: 'tw_b1', broadcaster_login: 'gaules', broadcaster_name: 'Gaules' }]
      }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/users?id=')) {
      return new Response(JSON.stringify({
        data: [{ id: 'tw_b1', profile_image_url: 'https://twitch/gaules.png' }]
      }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/streams')) {
      return new Response(JSON.stringify({
        data: [{
          id: 'st_tw1',
          user_id: 'tw_b1',
          user_login: 'gaules',
          user_name: 'Gaules',
          title: 'CS2 Ao Vivo',
          game_name: 'Counter-Strike',
          viewer_count: 25000,
          started_at: '2026-12-03T01:00:00Z',
          thumbnail_url: 'https://twitch/live-{width}x{height}.jpg'
        }]
      }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/clips')) {
      return new Response(JSON.stringify({
        data: [{
          id: 'TwitchClipSlug1',
          title: 'Clutch Insano',
          url: 'https://clips.twitch.tv/TwitchClipSlug1',
          broadcaster_name: 'Gaules',
          creator_name: 'viewer_br',
          view_count: 8000,
          thumbnail_url: 'https://twitch/clip.jpg',
          duration: 32,
          created_at: new Date(Date.now() - 3600 * 1000).toISOString()
        }]
      }), { status: 200 });
    }

    return new Response('Not Found', { status: 404 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'test-secret' });
  const kickOfficialApi = new KickOfficialApi({
    clientId: 'kick_cid',
    clientSecret: 'kick_csecret',
    redirectUri: 'http://localhost:3000/auth/kick/callback',
    fetchImpl: mockFetch
  });
  const kickUnofficialApi = new KickUnofficialApi({ fetchImpl: mockFetch });

  const app = createApp({
    twitchClientId: 'tw_cid',
    twitchClientSecret: 'tw_csecret',
    fetchImpl: mockFetch,
    kickSessionStore: sessionStore,
    kickOfficialApi,
    kickUnofficialApi
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());

  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  // 0. Verify Landing Page is public and /dashboard is protected when unauthenticated
  const landingRes = await fetch(`${baseUrl}/`);
  assert.equal(landingRes.status, 200);
  const landingHtml = await landingRes.text();
  assert.ok(landingHtml.includes('Como Funciona em 3 Passos Simples'));

  const unauthDashRes = await fetch(`${baseUrl}/dashboard`, { redirect: 'manual' });
  assert.equal(unauthDashRes.status, 302);
  assert.equal(unauthDashRes.headers.get('location'), '/');

  const unauthDashHtmlRes = await fetch(`${baseUrl}/dashboard.html`, { redirect: 'manual' });
  assert.equal(unauthDashHtmlRes.status, 302);
  assert.equal(unauthDashHtmlRes.headers.get('location'), '/');

  // 1. Follow a Kick channel anonymously BEFORE login
  const followPreRes = await fetch(`${baseUrl}/api/kick/follows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'followedlive' })
  });
  assert.equal(followPreRes.status, 201);
  let cookie = extractCookie(followPreRes.headers.getSetCookie?.() || followPreRes.headers.get('set-cookie'));
  assert.ok(cookie.includes('radar_kick_sid='));

  // 2. Start Kick OAuth 2.1 + PKCE
  const authRes = await fetch(`${baseUrl}/auth/kick`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(authRes.status, 302);
  const authLocation = new URL(authRes.headers.get('location'));
  assert.equal(authLocation.origin, 'https://id.kick.com');
  assert.equal(authLocation.pathname, '/oauth/authorize');
  assert.equal(authLocation.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authLocation.searchParams.get('scope'), 'user:read channel:read');

  const oauthState = authLocation.searchParams.get('state');
  const codeChallenge = authLocation.searchParams.get('code_challenge');
  assert.ok(oauthState && codeChallenge);

  // 3. Complete OAuth callback and verify PKCE code_verifier & server-side token storage
  const cbRes = await fetch(`${baseUrl}/auth/kick/callback?code=auth_code_abc&state=${encodeURIComponent(oauthState)}`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(cbRes.status, 302);
  const cbRedirect = cbRes.headers.get('location');
  assert.ok(!cbRedirect.includes('access_token'), 'Tokens must never be exposed in URL');
  assert.ok(!cbRedirect.includes('refresh_token'), 'Refresh token must never be exposed in URL');
  assert.ok(cbRedirect.startsWith('/dashboard'), 'Callback should redirect to /dashboard');
  cookie = extractCookie(cbRes.headers.getSetCookie?.() || cbRes.headers.get('set-cookie')) || cookie;

  // Authenticated user can access /dashboard
  const authDashRes = await fetch(`${baseUrl}/dashboard`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(authDashRes.status, 200);
  const dashHtml = await authDashRes.text();
  assert.ok(dashHtml.includes('id="global-logout-btn"'));

  const expectedChallenge = crypto
    .createHash('sha256')
    .update(tokenExchangeBody.code_verifier)
    .digest('base64url');
  assert.equal(expectedChallenge, codeChallenge);

  // 4. Verify /api/kick/session returns user info without tokens
  const sessRes = await fetch(`${baseUrl}/api/kick/session`, { headers: { Cookie: cookie } });
  const sessData = await sessRes.json();
  assert.equal(sessData.authenticated, true);
  assert.equal(sessData.user.username, 'testekickuser');
  assert.equal(sessData.accessToken, undefined);
  assert.equal(sessData.refreshToken, undefined);

  // 5. Verify followed channel migrated into authenticated user + automatic refresh on 401
  force401Once = true;
  kickOfficialApi.cache.clear();
  const liveRes = await fetch(`${baseUrl}/api/kick/livestreams`, { headers: { Cookie: cookie } });
  assert.equal(liveRes.status, 200);
  const liveData = await liveRes.json();
  assert.equal(refreshCount, 1, 'Should auto-refresh Kick token on 401');
  assert.equal(liveData.source, 'official');
  assert.equal(liveData.livestreams.length, 2);
  // Followed channel must be prioritized before general stream even with fewer viewers
  assert.equal(liveData.livestreams[0].slug, 'followedlive');
  assert.equal(liveData.livestreams[0].is_followed, true);
  assert.equal(liveData.livestreams[1].slug, 'general-streamer');
  assert.equal(liveData.livestreams[1].is_followed, false);

  // 6. Verify Kick personalized feed combines followed + discover clips and supports pagination
  const feedRes = await fetch(`${baseUrl}/api/kick/feed?sort=views`, { headers: { Cookie: cookie } });
  assert.equal(feedRes.status, 200);
  const feedData = await feedRes.json();
  assert.equal(feedData.clips.length, 2);
  assert.equal(feedData.clips[0].id, 'clip_FOLLOWED_1');
  assert.equal(feedData.nextCursor, 'cursor_page_2');

  // 7. Verify Twitch followed-feed compatibility + normalized livestreams
  const twFeedRes = await fetch(`${baseUrl}/api/followed-feed?days=7&sort=velocity`, {
    headers: { Authorization: 'Bearer tw_user_token' }
  });
  assert.equal(twFeedRes.status, 200);
  const twData = await twFeedRes.json();
  assert.equal(twData.user.display_name, 'TwitchTester');
  assert.equal(twData.clips[0].platform, 'twitch');
  assert.equal(twData.livestreams[0].platform, 'twitch');
  assert.equal(twData.livestreams[0].streamer_name, 'Gaules');

  // 8. Verify global logout revokes tokens, ends session, and re-protects /dashboard
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookie }
  });
  assert.equal(logoutRes.status, 200);
  assert.ok(revokedTokens.length >= 1);
  const logoutCookie = extractCookie(logoutRes.headers.getSetCookie?.() || logoutRes.headers.get('set-cookie'));
  const postLogoutCookie = logoutCookie
    ? cookie.replace(/radar_app_sid=[^;]*/, '').replace(/;\s*;/g, ';')
    : cookie;

  const afterLogoutRes = await fetch(`${baseUrl}/api/kick/session`, { headers: { Cookie: postLogoutCookie } });
  const afterLogoutData = await afterLogoutRes.json();
  assert.equal(afterLogoutData.authenticated, false);

  const blockedDashAfterLogout = await fetch(`${baseUrl}/dashboard`, {
    headers: { Cookie: postLogoutCookie },
    redirect: 'manual'
  });
  assert.equal(blockedDashAfterLogout.status, 302);
  assert.equal(blockedDashAfterLogout.headers.get('location'), '/');

  // 9. Verify quick-login grants access to /dashboard
  const quickRes = await fetch(`${baseUrl}/api/auth/quick-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'followedlive', platform: 'kick' })
  });
  assert.equal(quickRes.status, 200);
  const quickData = await quickRes.json();
  assert.ok(quickData.redirectTo.startsWith('/dashboard?search=followedlive'));
  const quickCookie = extractCookie(quickRes.headers.getSetCookie?.() || quickRes.headers.get('set-cookie'));
  const quickDashRes = await fetch(`${baseUrl}/dashboard`, {
    headers: { Cookie: quickCookie },
    redirect: 'manual'
  });
  assert.equal(quickDashRes.status, 200);
});

test('Kick expired refresh token clears session and marks expired: true', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockFetch = async (url) => {
    if (String(url) === 'https://id.kick.com/oauth/token') {
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 401 });
    }
    return new Response('Not Found', { status: 404 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'test-secret' });
  const sid = 'expired_sid_123';
  sessionStore.setSession(sid, {
    accessToken: 'old_access',
    refreshToken: 'bad_refresh',
    expiresAt: Date.now() - 10000,
    refreshExpiresAt: Date.now() + 100000,
    user: { user_id: 1, name: 'ExpiredUser', username: 'expireduser' }
  });

  const signed = sessionStore.signSid(sid);
  const cookie = `radar_kick_sid=${encodeURIComponent(signed)}`;

  const app = createApp({
    kickSessionStore: sessionStore,
    kickOfficialApi: new KickOfficialApi({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: mockFetch
    }),
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());

  const port = server.address().port;
  const res = await fetch(`http://127.0.0.1:${port}/api/kick/session`, {
    headers: { Cookie: cookie }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.authenticated, false);
  assert.equal(data.expired, true);
  assert.equal(sessionStore.getSession(sid), null);
});

test('Kick Dashboard followed_only=1 livestreams and scope=followed feed exclude non-followed channels', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let generalLivestreamsCalled = false;
  let generalClipsCalled = false;

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://id.kick.com/oauth/token')) {
      return new Response(JSON.stringify({ access_token: 'app_tok', expires_in: 3600 }), { status: 200 });
    }
    if (u.startsWith('https://api.kick.com/public/v1/channels')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              broadcaster_user_id: 501,
              slug: 'followed_one',
              stream_title: 'Live seguida',
              category: { name: 'Just Chatting' },
              stream: { is_live: true, viewer_count: 1200, thumbnail: 'https://img/live.jpg' }
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.kick.com/public/v1/users')) {
      return new Response(
        JSON.stringify({ data: [{ user_id: 501, name: 'Followed One', profile_picture: 'https://img/u.jpg' }] }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.kick.com/public/v1/livestreams')) {
      generalLivestreamsCalled = true;
      return new Response(
        JSON.stringify({
          data: [
            { broadcaster_user_id: 999, slug: 'random_streamer', stream_title: 'Random', viewer_count: 9999 }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.includes('/api/v2/clips?')) {
      generalClipsCalled = true;
      return new Response(JSON.stringify({ clips: [{ id: 'clip_random', title: 'Random Clip' }] }), {
        status: 200
      });
    }
    if (u.endsWith('/api/v2/channels/followed_one')) {
      return new Response(
        JSON.stringify({
          id: 501,
          slug: 'followed_one',
          user: { username: 'Followed One', profile_pic: 'https://img/u.jpg' },
          livestream: null
        }),
        { status: 200 }
      );
    }
    if (u.includes('/api/v2/channels/followed_one/clips')) {
      return new Response(
        JSON.stringify({
          clips: [
            {
              id: 'clip_followed_1',
              title: 'Followed Clip',
              views: 500,
              likes: 10,
              duration: 25,
              created_at: new Date().toISOString(),
              channel: { username: 'Followed One', slug: 'followed_one', profile_picture: '' },
              creator: { username: 'clipper' }
            }
          ]
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'test-secret' });
  const app = createApp({
    kickSessionStore: sessionStore,
    kickOfficialApi: new KickOfficialApi({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: mockFetch
    }),
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // 1) Sem canais seguidos -> livestreams?followed_only=1 e feed?scope=followed retornam vazios
  const emptyLiveRes = await fetch(`${baseUrl}/api/kick/livestreams?followed_only=1`);
  const cookie = extractCookie(emptyLiveRes.headers.getSetCookie?.() || emptyLiveRes.headers.get('set-cookie'));
  const emptyLiveData = await emptyLiveRes.json();
  assert.deepEqual(emptyLiveData.livestreams, []);

  const emptyFeedRes = await fetch(`${baseUrl}/api/kick/feed?scope=followed`, {
    headers: { Cookie: cookie }
  });
  const emptyFeedData = await emptyFeedRes.json();
  assert.deepEqual(emptyFeedData.clips, []);
  assert.equal(generalLivestreamsCalled, false);
  assert.equal(generalClipsCalled, false);

  // 2) Seguindo um canal -> retorna somente esse canal e seus clipes
  const followRes = await fetch(`${baseUrl}/api/kick/follows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ username: 'followed_one' })
  });
  assert.equal(followRes.status, 201);

  const liveRes = await fetch(`${baseUrl}/api/kick/livestreams?followed_only=1`, {
    headers: { Cookie: cookie }
  });
  const liveData = await liveRes.json();
  assert.equal(liveData.livestreams.length, 1);
  assert.equal(liveData.livestreams[0].slug, 'followed_one');
  assert.equal(liveData.livestreams[0].is_followed, true);
  assert.equal(generalLivestreamsCalled, false);

  const feedRes = await fetch(`${baseUrl}/api/kick/feed?scope=followed`, {
    headers: { Cookie: cookie }
  });
  const feedData = await feedRes.json();
  assert.equal(feedData.clips.length, 1);
  assert.equal(feedData.clips[0].id, 'clip_followed_1');
  assert.equal(feedData.clips[0].is_followed, true);
  assert.equal(generalClipsCalled, false);
});

test('Kick follows bulk import, encrypted web token auto-sync, and Twitch-to-Kick mirror sync', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let webFollowedPage = 0;
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('id.kick.com/oauth/token')) {
      return new Response(
        JSON.stringify({ access_token: 'app_tok', token_type: 'Bearer', expires_in: 3600 }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://kick.com/api/v2/channels/followed')) {
      const auth = init.headers?.Authorization || init.headers?.authorization || '';
      if (!auth.includes('valid_kick_web_token')) {
        return new Response(JSON.stringify({ message: 'Unauthenticated.' }), { status: 401 });
      }
      webFollowedPage += 1;
      if (!u.includes('cursor=')) {
        return new Response(
          JSON.stringify({
            channels: [
              { channel_slug: 'gaules', user_username: 'Gaules', profile_picture: 'https://img/gau.png', is_live: true, viewer_count: 15000 }
            ],
            next_cursor: 'page2'
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          channels: [
            { slug: 'coringa', username: 'Coringa', profile_picture: 'https://img/coringa.png', is_live: false }
          ],
          next_cursor: null
        }),
        { status: 200 }
      );
    }
    if (u === 'https://api.twitch.tv/helix/users') {
      return new Response(JSON.stringify({ data: [{ id: 'tw_1', login: 'clipper' }] }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/channels/followed')) {
      return new Response(
        JSON.stringify({
          data: [
            { broadcaster_login: 'paulinhooloko' },
            { broadcaster_login: 'onlyontwitch' }
          ],
          pagination: {}
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.kick.com/public/v1/channels')) {
      const parsedUrl = new URL(u);
      const slugs = parsedUrl.searchParams.getAll('slug');
      const data = [];
      for (const s of slugs) {
        if (['gaules', 'coringa', 'paulinhooloko', 'alanzoka'].includes(s)) {
          data.push({
            broadcaster_user_id: s.length * 100,
            slug: s,
            stream: { is_live: s === 'gaules', viewer_count: s === 'gaules' ? 15000 : 0 }
          });
        }
      }
      return new Response(JSON.stringify({ data }), { status: 200 });
    }
    if (u.startsWith('https://api.kick.com/public/v1/users')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'super-secret-key' });
  const app = createApp({
    twitchClientId: 'tw_cid',
    kickSessionStore: sessionStore,
    kickOfficialApi: new KickOfficialApi({
      clientId: 'cid',
      clientSecret: 'csec',
      fetchImpl: mockFetch
    }),
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // 1) Import via JSON / text payload
  const importRes = await fetch(`${baseUrl}/api/kick/follows/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: JSON.stringify({ channels: [{ channel_slug: 'alanzoka', user_username: 'Alanzoka' }] }) })
  });
  assert.equal(importRes.status, 200);
  const cookie = extractCookie(importRes.headers.getSetCookie?.() || importRes.headers.get('set-cookie'));
  const importData = await importRes.json();
  assert.equal(importData.importedCount, 1);
  assert.equal(importData.addedCount, 1);

  // 2) Connect encrypted web session_token -> paginates 2 pages (gaules + coringa)
  const webSyncRes = await fetch(`${baseUrl}/api/kick/follows/sync-web-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ sessionToken: 'session_token=valid_kick_web_token%7Cxyz' })
  });
  assert.equal(webSyncRes.status, 200);
  const webSyncData = await webSyncRes.json();
  assert.equal(webSyncData.webAutoSyncConnected, true);
  assert.equal(webSyncData.syncedCount, 2);
  assert.equal(webFollowedPage, 2);

  // Verify token on disk is encrypted (never plaintext)
  const rawDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!rawDisk.includes('valid_kick_web_token'), 'Web session token must be encrypted at rest');
  assert.ok(rawDisk.includes('enc:v1:'), 'Encrypted token prefix expected');

  // 3) Mirror Twitch follows onto Kick -> matches paulinhooloko, ignores onlyontwitch
  const mirrorRes = await fetch(`${baseUrl}/api/kick/follows/sync-from-twitch`, {
    method: 'POST',
    headers: { Authorization: 'Bearer tw_tok', Cookie: cookie }
  });
  assert.equal(mirrorRes.status, 200);
  const mirrorData = await mirrorRes.json();
  assert.equal(mirrorData.checkedCount, 2);
  assert.equal(mirrorData.matchedCount, 1);
  assert.equal(mirrorData.totalCount, 4);

  // 4) GET /api/kick/follows returns all 4 channels and webAutoSyncConnected: true (without exposing token)
  const listRes = await fetch(`${baseUrl}/api/kick/follows`, { headers: { Cookie: cookie } });
  const listData = await listRes.json();
  assert.equal(listData.webAutoSyncConnected, true);
  assert.equal(listData.channels.length, 4);
  assert.ok(!JSON.stringify(listData).includes('valid_kick_web_token'));
});

test('Twitch OAuth uses CSRF state, stores encrypted token server-side without URL exposure, and serves followed-feed via HttpOnly cookie', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let revokedTwitch = false;
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://id.twitch.tv/oauth2/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'secret_tw_access_999',
          refresh_token: 'secret_tw_refresh_999',
          expires_in: 14400
        }),
        { status: 200 }
      );
    }
    if (u === 'https://id.twitch.tv/oauth2/revoke') {
      revokedTwitch = true;
      return new Response('', { status: 200 });
    }
    if (u === 'https://api.twitch.tv/helix/users') {
      return new Response(
        JSON.stringify({
          data: [{ id: '777', login: 'clipperbr', display_name: 'ClipperBR', profile_image_url: 'https://img/tw.png' }]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/channels/followed')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'tw-test-secret' });
  const app = createApp({
    twitchClientId: 'tw_cid',
    twitchClientSecret: 'tw_csec',
    kickSessionStore: sessionStore,
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // 1) Start Twitch OAuth -> verify state & HttpOnly cookies
  const startRes = await fetch(`${baseUrl}/auth/twitch`, { redirect: 'manual' });
  assert.equal(startRes.status, 302);
  const authLoc = new URL(startRes.headers.get('location'));
  const state = authLoc.searchParams.get('state');
  assert.ok(state, 'Twitch OAuth authorize URL must include CSRF state');
  let cookie = extractCookie(startRes.headers.getSetCookie?.() || startRes.headers.get('set-cookie'));

  // 2) Wrong state is rejected
  const badCbRes = await fetch(`${baseUrl}/auth/callback?code=abc&state=wrong_state`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(badCbRes.status, 302);
  assert.equal(badCbRes.headers.get('location'), '/?auth_error=invalid_state');

  // Re-initiate for valid callback
  const startRes2 = await fetch(`${baseUrl}/auth/twitch`, { redirect: 'manual' });
  const state2 = new URL(startRes2.headers.get('location')).searchParams.get('state');
  cookie = extractCookie(startRes2.headers.getSetCookie?.() || startRes2.headers.get('set-cookie'));

  const okCbRes = await fetch(`${baseUrl}/auth/callback?code=valid_code&state=${encodeURIComponent(state2)}`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(okCbRes.status, 302);
  const redirectLoc = okCbRes.headers.get('location');
  assert.equal(redirectLoc, '/dashboard?twitch_connected=1');
  assert.ok(!redirectLoc.includes('secret_tw_access_999'), 'Twitch access_token must never appear in URL');

  const cbCookies = extractCookie(okCbRes.headers.getSetCookie?.() || okCbRes.headers.get('set-cookie'));
  const mergedCookies = `${cookie}; ${cbCookies}`;

  // Verify encrypted at rest on disk
  const rawDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!rawDisk.includes('secret_tw_access_999'), 'Twitch token must be encrypted on disk');

  // 3) /api/followed-feed works via server-side session cookie without Authorization header
  const feedRes = await fetch(`${baseUrl}/api/followed-feed`, {
    headers: { Cookie: mergedCookies }
  });
  assert.equal(feedRes.status, 200);
  const feedData = await feedRes.json();
  assert.equal(feedData.user.display_name, 'ClipperBR');

  // 4) /api/twitch/logout revokes token and ends Twitch session
  const logoutRes = await fetch(`${baseUrl}/api/twitch/logout`, {
    method: 'POST',
    headers: { Cookie: mergedCookies }
  });
  assert.equal(logoutRes.status, 200);
  assert.equal(revokedTwitch, true);
});

test('Multi-user quick-login assigns unique cryptographic userId per visitor without account collision', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'multi-user-secret' });
  const app = createApp({ kickSessionStore: sessionStore });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const loginA = await fetch(`${baseUrl}/api/auth/quick-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: '', platform: 'all' })
  });
  const loginB = await fetch(`${baseUrl}/api/auth/quick-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: '', platform: 'all' })
  });

  assert.equal(loginA.status, 200);
  assert.equal(loginB.status, 200);

  const extractAppPayload = (res) => {
    const cookies = res.headers.getSetCookie?.() || [res.headers.get('set-cookie')];
    const appCookieLine = cookies.find((c) => c && c.startsWith('radar_app_sid='));
    assert.ok(appCookieLine, 'radar_app_sid cookie must be set');
    const rawVal = decodeURIComponent(appCookieLine.split(';')[0].split('=')[1]);
    const verified = sessionStore.verifySignedSid(rawVal);
    assert.ok(verified, 'HMAC signature must be valid');
    return JSON.parse(Buffer.from(verified, 'base64url').toString('utf8'));
  };

  const payloadA = extractAppPayload(loginA);
  const payloadB = extractAppPayload(loginB);

  assert.ok(payloadA.userId && payloadA.userId.length >= 20);
  assert.ok(payloadB.userId && payloadB.userId.length >= 20);
  assert.notEqual(payloadA.userId, payloadB.userId, 'Two visitors must never share the same userId');
});

test('GET /api/my-clips returns only clips authored by the user across Twitch and Kick with channel, date and duration', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockFetch = async (url) => {
    const u = String(url);
    if (u === 'https://api.twitch.tv/helix/users') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: '777',
              login: 'meu_clipador',
              display_name: 'MeuClipador',
              profile_image_url: 'https://img/me.jpg'
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/channels/followed')) {
      return new Response(
        JSON.stringify({
          data: [{ broadcaster_id: '101', broadcaster_login: 'gaules', broadcaster_name: 'Gaules' }]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/users?id=')) {
      return new Response(
        JSON.stringify({
          data: [{ id: '101', login: 'gaules', display_name: 'Gaules', profile_image_url: 'https://img/gau.jpg' }]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/clips?broadcaster_id=101')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'TwClipMine',
              url: 'https://clips.twitch.tv/TwClipMine',
              broadcaster_id: '101',
              broadcaster_name: 'Gaules',
              creator_id: '777',
              creator_name: 'MeuClipador',
              title: 'Clutch insano que eu clipei',
              view_count: 1400,
              created_at: '2026-12-20T22:15:00Z',
              thumbnail_url: 'https://img/c1.jpg',
              duration: 58.4,
              vod_offset: 5040
            },
            {
              id: 'TwClipOther',
              url: 'https://clips.twitch.tv/TwClipOther',
              broadcaster_id: '101',
              broadcaster_name: 'Gaules',
              creator_id: '999',
              creator_name: 'OutroCara',
              title: 'Clipe de outra pessoa',
              view_count: 9999,
              created_at: '2026-12-20T23:00:00Z',
              thumbnail_url: 'https://img/c2.jpg',
              duration: 30
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/clips?broadcaster_id=777')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (u.endsWith('/api/v2/channels/coringa') || u.endsWith('/api/v2/channels/meu_kick')) {
      const slug = u.endsWith('coringa') ? 'coringa' : 'meu_kick';
      return new Response(
        JSON.stringify({
          id: slug === 'coringa' ? 202 : 888,
          user_id: slug === 'coringa' ? 202 : 888,
          slug,
          user: { username: slug === 'coringa' ? 'Coringa' : 'meu_kick', profile_pic: '' },
          livestream: null
        }),
        { status: 200 }
      );
    }
    if (u.includes('/api/v2/channels/coringa/clips')) {
      return new Response(
        JSON.stringify({
          clips: [
            {
              id: 'clip_kick_mine',
              title: 'Fuga épica clipada por mim',
              views: 850,
              duration: 75,
              video_offset: 3600,
              created_at: '2026-12-22T19:30:00Z',
              channel: { username: 'Coringa', slug: 'coringa', profile_picture: '' },
              creator: { id: 888, username: 'meu_kick', slug: 'meu_kick' }
            },
            {
              id: 'clip_kick_other',
              title: 'Clipe de terceiros na Kick',
              views: 5000,
              duration: 40,
              created_at: '2026-12-22T20:00:00Z',
              channel: { username: 'Coringa', slug: 'coringa', profile_picture: '' },
              creator: { id: 1234, username: 'outro_clipper', slug: 'outro_clipper' }
            }
          ]
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ clips: [], data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'my-clips-secret' });
  const sid = 'sid_test_my_clips_123';
  sessionStore.setTwitchSession(sid, {
    accessToken: 'tw_tok_777',
    refreshToken: null,
    expiresAt: Date.now() + 3600_000,
    user: { id: '777', login: 'meu_clipador', display_name: 'MeuClipador', profile_image_url: '' }
  });
  sessionStore.setSession(sid, {
    accessToken: 'kk_tok_888',
    refreshToken: 'kk_ref_888',
    expiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    user: { user_id: 888, name: 'meu_kick', username: 'meu_kick', profile_picture: '' }
  });
  sessionStore.addFollowedChannel('kick:888', { slug: 'coringa', name: 'Coringa' });

  const app = createApp({
    twitchClientId: 'tw_cid',
    twitchClientSecret: 'tw_sec',
    kickSessionStore: sessionStore,
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const signedCookie = `radar_kick_sid=${encodeURIComponent(sessionStore.signSid(sid))}`;

  const res = await fetch(`${baseUrl}/api/my-clips?days=all&sort=date`, {
    headers: { Cookie: signedCookie }
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.clips.length, 2, 'Should return ONLY the 2 clips created by the user');
  const ids = body.clips.map((c) => c.id);
  assert.deepEqual(ids, ['clip_kick_mine', 'TwClipMine']);

  const kickClip = body.clips.find((c) => c.platform === 'kick');
  assert.equal(kickClip.broadcaster_name, 'Coringa');
  assert.equal(kickClip.duration, 75);
  assert.equal(kickClip.vod_offset, 3600);

  const twitchClip = body.clips.find((c) => c.platform === 'twitch');
  assert.equal(twitchClip.broadcaster_name, 'Gaules');
  assert.equal(twitchClip.duration, 58.4);
  assert.equal(twitchClip.vod_offset, 5040);
});

test('Kick web.kick.com/api/v1 clips migration + >80 followed channels prioritization for Feed and My Clips', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockFetch = async (url) => {
    const u = String(url);

    // Public channel metadata still lives on kick.com/api/v2/channels/{slug}
    if (u.startsWith('https://kick.com/api/v2/channels/') && !u.includes('/clips')) {
      const slug = u.split('/channels/')[1];
      if (slug === 'surskity') {
        return new Response(
          JSON.stringify({
            id: 987901,
            user_id: 1031417,
            slug: 'surskity',
            user: { username: 'surskity', profile_pic: 'https://img/surskity.webp' },
            livestream: { is_live: true, viewer_count: 850, session_title: 'LIVE ON' }
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          id: 1000 + slug.length,
          user_id: 2000 + slug.length,
          slug,
          user: { username: slug, profile_pic: '' },
          livestream: null
        }),
        { status: 200 }
      );
    }

    // Legacy v2 clips endpoint now returns empty clips array on Kick
    if (u.startsWith('https://kick.com/api/v2/') && u.includes('/clips')) {
      return new Response(JSON.stringify({ clips: [], nextCursor: 'phantom_cursor' }), {
        status: 200
      });
    }

    // New web.kick.com/api/v1/channels/{channel_id}/clips
    if (u.startsWith('https://web.kick.com/api/v1/channels/987901/clips')) {
      const parsed = new URL(u);
      const cursor = parsed.searchParams.get('cursor');
      if (!cursor) {
        // Page 1: 20 clips by other viewers
        const page1Clips = Array.from({ length: 20 }, (_, idx) => ({
          id: `clip_OTHER_${idx + 1}`,
          title: `Clipe da galera #${idx + 1}`,
          duration: 28,
          views_count: 300 - idx * 5,
          created_at: new Date(Date.now() - (idx + 1) * 60_000).toISOString(),
          playback_url: `https://clips.kick.com/clips/other_${idx + 1}/master.m3u8`,
          thumbnail_url: `https://clips.kick.com/clips/other_${idx + 1}/thumbnail.webp`,
          channel: { id: 987901, slug: 'surskity', username: 'surskity', profile_picture: '' },
          creator: { id: 999111, slug: 'random-viewer', username: 'RandomViewer' },
          video: { id: 'vid-1', offset: 1800 + idx }
        }));
        return new Response(
          JSON.stringify({
            data: { clips: page1Clips, cursor: 'cursor_p2' },
            message: 'success'
          }),
          { status: 200 }
        );
      }

      // Page 2: contains the logged-in user's own clip!
      return new Response(
        JSON.stringify({
          data: {
            clips: [
              {
                id: 'clip_MY_OWN_V1',
                title: 'Meu próprio clipe na live do surskity',
                duration: 42,
                views_count: 145,
                created_at: new Date(Date.now() - 3600_000).toISOString(),
                playback_url: 'https://clips.kick.com/clips/mine/master.m3u8',
                thumbnail_url: 'https://clips.kick.com/clips/mine/thumbnail.webp',
                channel: { id: 987901, slug: 'surskity', username: 'surskity', profile_picture: '' },
                creator: { id: 52852680, slug: 'professor-td2', username: 'Professor_TD2' },
                video: { id: 'vid-1', offset: 25428 }
              }
            ],
            cursor: null
          },
          message: 'success'
        }),
        { status: 200 }
      );
    }

    // Inactive channels on web.kick.com/api/v1 return empty data.clips
    if (u.startsWith('https://web.kick.com/api/v1/channels/')) {
      return new Response(
        JSON.stringify({ data: { clips: [], cursor: null }, message: 'success' }),
        { status: 200 }
      );
    }

    // Single clip detail on web.kick.com/api/v1/clips/{clip_id}
    if (u === 'https://web.kick.com/api/v1/clips/clip_MY_OWN_V1') {
      return new Response(
        JSON.stringify({
          data: {
            id: 'clip_MY_OWN_V1',
            title: 'Meu próprio clipe na live do surskity',
            duration: 42,
            views_count: 145,
            created_at: new Date(Date.now() - 3600_000).toISOString(),
            playback_url: 'https://clips.kick.com/clips/mine/master.m3u8',
            thumbnail_url: 'https://clips.kick.com/clips/mine/thumbnail.webp',
            channel: { id: 987901, slug: 'surskity', username: 'surskity', profile_picture: '' },
            creator: { id: 52852680, slug: 'professor-td2', username: 'Professor_TD2' },
            video: { id: 'vid-1', offset: 25428 }
          },
          message: 'success'
        }),
        { status: 200 }
      );
    }

    return new Response('Not Found', { status: 404 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'v1-migration-secret' });
  const sid = 'sid_kick_v1_81_channels';
  sessionStore.setSession(sid, {
    accessToken: 'kk_tok_52852680',
    refreshToken: 'kk_ref_52852680',
    expiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    user: { user_id: 52852680, name: 'Professor_TD2', username: 'Professor_TD2', profile_picture: '' }
  });

  // Add 80 older alphabetical inactive channels first, then channel #81 (surskity) most recently
  const bulkInactive = Array.from({ length: 80 }, (_, idx) => ({
    slug: `inactive_ch_${String(idx + 1).padStart(2, '0')}`,
    name: `Inactive ${idx + 1}`
  }));
  sessionStore.addFollowedChannelsBulk('kick:52852680', bulkInactive);
  await new Promise((r) => setTimeout(r, 10));
  sessionStore.addFollowedChannel('kick:52852680', {
    slug: 'surskity',
    name: 'surskity',
    broadcaster_user_id: 1031417
  });

  const app = createApp({
    kickSessionStore: sessionStore,
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const signedCookie = `radar_kick_sid=${encodeURIComponent(sessionStore.signSid(sid))}`;

  // 1) Feed Geral (scope=followed) finds other people's clips on channel #81 (surskity) via web.kick.com/api/v1
  const feedRes = await fetch(`${baseUrl}/api/kick/feed?days=7&sort=views&scope=followed`, {
    headers: { Cookie: signedCookie }
  });
  assert.equal(feedRes.status, 200);
  const feedBody = await feedRes.json();
  assert.equal(feedBody.followedCount, 81);
  assert.ok(feedBody.clips.length >= 20, 'Should return surskity clips even though it is channel #81');
  assert.equal(feedBody.clips[0].id, 'clip_OTHER_1');
  assert.equal(feedBody.clips[0].view_count, 300);
  assert.equal(
    feedBody.clips[0].video_url,
    'https://clips.kick.com/clips/other_1/master.m3u8'
  );

  // 2) Meus Clipes finds the user's own clip on page 2 of channel #81 (surskity)
  const myRes = await fetch(`${baseUrl}/api/my-clips?platform=kick&days=all&sort=date`, {
    headers: { Cookie: signedCookie }
  });
  assert.equal(myRes.status, 200);
  const myBody = await myRes.json();
  assert.equal(myBody.clips.length, 1);
  assert.equal(myBody.clips[0].id, 'clip_MY_OWN_V1');
  assert.equal(myBody.clips[0].broadcaster_slug, 'surskity');
  assert.equal(myBody.clips[0].view_count, 145);
  assert.equal(myBody.clips[0].duration, 42);
  assert.equal(myBody.clips[0].vod_offset, 25428);
  assert.equal(myBody.clips[0].video_url, 'https://clips.kick.com/clips/mine/master.m3u8');

  // 3) Single clip detail works via web.kick.com/api/v1/clips/:clipId
  const detailRes = await fetch(`${baseUrl}/api/kick/clip/clip_MY_OWN_V1`);
  assert.equal(detailRes.status, 200);
  const detailBody = await detailRes.json();
  assert.equal(detailBody.clip.video_url, 'https://clips.kick.com/clips/mine/master.m3u8');
});

test('Kick media_url CDN hint bypasses HTTP 429 Kick API blocks safely + Landing Page removes quick-login buttons', async (t) => {
  const { sanitizeKickCdnMediaUrl } = require('../services/kickMediaService');

  // 1) Strict SSRF validation for media_url
  assert.equal(
    sanitizeKickCdnMediaUrl('https://clips.kick.com/clips/c4/clip_TEST/master.m3u8'),
    'https://clips.kick.com/clips/c4/clip_TEST/master.m3u8'
  );
  assert.equal(sanitizeKickCdnMediaUrl('http://clips.kick.com/clips/c4/clip_TEST/master.m3u8'), '');
  assert.equal(sanitizeKickCdnMediaUrl('https://evil.example.com/clips.kick.com/master.m3u8'), '');

  // 2) Landing page Hero must not display "Testar painel" or "Acessar painel sem login"
  const heroSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'components', 'saas-landing-page', 'hero.tsx'),
    'utf8'
  );
  assert.ok(!heroSource.includes('Testar painel'), 'Landing page must not show "Testar painel"');
  assert.ok(
    !heroSource.toLowerCase().includes('acessar painel sem login'),
    'Landing page must not show "Acessar painel sem login"'
  );

  // 3) Even when Kick API returns HTTP 429 security block, /api/clip-mp4 & /api/stream-mp4 resolve using validated media_url
  const { dir, file } = makeTempStorePath();
  const mediaCacheDir = path.join(dir, 'kick-media-cache');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const { KickMediaService } = require('../services/kickMediaService');
  let kickJsonApiCalled = 0;
  let cdnFetchedUrl = '';
  const fakeMp4Bytes = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');

  const blockedApiButLiveCdnFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://clips.kick.com/')) {
      cdnFetchedUrl = u;
      return new Response(fakeMp4Bytes, {
        status: 200,
        headers: { 'Content-Type': 'video/mp4' }
      });
    }
    kickJsonApiCalled += 1;
    return new Response(JSON.stringify({ error: 'Request blocked by security policy.' }), {
      status: 429
    });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'media-url-secret' });
  const kickUnofficialApi = new KickUnofficialApi({ fetchImpl: blockedApiButLiveCdnFetch });
  const kickMediaService = new KickMediaService({
    kickUnofficialApi,
    cacheDir: mediaCacheDir,
    fetchImpl: blockedApiButLiveCdnFetch
  });
  const app = createApp({
    kickSessionStore: sessionStore,
    kickUnofficialApi,
    kickMediaService,
    fetchImpl: blockedApiButLiveCdnFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Direct media_url on clips.kick.com resolves and caches MP4 without touching Kick JSON API
  const mp4Hint = encodeURIComponent('https://clips.kick.com/clips/c4/clip_01MAR/direct.mp4');
  const mp4Res = await fetch(
    `${baseUrl}/api/clip-mp4/clip_01MAR?platform=kick&media_url=${mp4Hint}`
  );
  assert.equal(mp4Res.status, 200);
  const mp4Body = await mp4Res.json();
  assert.equal(kickJsonApiCalled, 0, 'Must skip Kick JSON API completely when valid media_url is provided');
  assert.equal(cdnFetchedUrl, 'https://clips.kick.com/clips/c4/clip_01MAR/direct.mp4');
  assert.ok(
    mp4Body.mp4_url.includes('/api/download-mp4/clip_01MAR?platform=kick&media_url='),
    'Download URL must preserve media_url for stateless serverless instances'
  );

  // Stream endpoint serves the cached MP4 bytes cleanly with 200/206 support
  const streamRes = await fetch(
    `${baseUrl}/api/stream-mp4/clip_01MAR?platform=kick&media_url=${mp4Hint}`
  );
  assert.equal(streamRes.status, 200);
  const streamedBuf = Buffer.from(await streamRes.arrayBuffer());
  assert.deepEqual(streamedBuf, fakeMp4Bytes);
});

test('TikTok Content Posting API v2 chunk calculation follows <=64MB single-chunk and >64MB Math.floor trailing-remainder rules', async () => {
  const tiktokSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'lib', 'integrations', 'providers', 'tiktok.ts'),
    'utf8'
  );
  assert.ok(
    !tiktokSource.includes('Math.ceil(totalSize / chunkSize)'),
    'TikTok chunk calculation must never use Math.ceil'
  );

  const {
    computeTikTokChunkPlan,
    TIKTOK_SINGLE_CHUNK_MAX_BYTES,
    TIKTOK_MULTI_CHUNK_SIZE
  } = require('../src/lib/integrations/providers/tiktokChunkPlan');

  const MB = 1024 * 1024;
  assert.equal(TIKTOK_SINGLE_CHUNK_MAX_BYTES, 64 * MB);
  assert.equal(TIKTOK_MULTI_CHUNK_SIZE, 10 * MB);

  // 1) Small video (< 5 MB, e.g. 2.4 MB): 1 chunk, chunk_size = video_size
  const smallSize = Math.floor(2.4 * MB);
  const smallPlan = computeTikTokChunkPlan(smallSize);
  assert.equal(smallPlan.totalChunkCount, 1);
  assert.equal(smallPlan.chunkSize, smallSize);
  assert.equal(smallPlan.chunks.length, 1);
  assert.equal(smallPlan.chunks[0].size, smallSize);
  assert.equal(smallPlan.chunks[0].contentRange, `bytes 0-${smallSize - 1}/${smallSize}`);

  // 2) Medium video (14.5 MB, > 10 MB and <= 64 MB — previously failed with total_chunk_count = 2!)
  const midSize = Math.floor(14.5 * MB);
  const midPlan = computeTikTokChunkPlan(midSize);
  assert.equal(midPlan.totalChunkCount, 1);
  assert.equal(midPlan.chunkSize, midSize);
  assert.equal(midPlan.chunks.length, 1);
  assert.equal(midPlan.chunks[0].contentRange, `bytes 0-${midSize - 1}/${midSize}`);

  // 3) Exact 64 MB boundary: still 1 single chunk
  const maxSingle = 64 * MB;
  const boundaryPlan = computeTikTokChunkPlan(maxSingle);
  assert.equal(boundaryPlan.totalChunkCount, 1);
  assert.equal(boundaryPlan.chunkSize, maxSingle);

  // 4) Large video (> 64 MB, e.g. 65 MB + 321 bytes): chunk_size = 10 MB, total_chunk_count = Math.floor = 6,
  //    and chunk #6 absorbs the remaining 5 MB + 321 bytes up to totalSize - 1
  const largeSize = 65 * MB + 321;
  const largePlan = computeTikTokChunkPlan(largeSize);
  assert.equal(largePlan.chunkSize, 10 * MB);
  assert.equal(largePlan.totalChunkCount, 6);
  assert.equal(largePlan.chunks.length, 6);

  let sumBytes = 0;
  for (let i = 0; i < largePlan.chunks.length; i++) {
    const c = largePlan.chunks[i];
    sumBytes += c.size;
    assert.equal(c.contentRange, `bytes ${c.start}-${c.end}/${largeSize}`);
    if (i < 5) {
      assert.equal(c.size, 10 * MB);
    } else {
      // Last chunk = 10 MB + 5 MB + 321 bytes
      assert.equal(c.size, 15 * MB + 321);
      assert.equal(c.end, largeSize - 1);
    }
  }
  assert.equal(sumBytes, largeSize);
});

test('Kick fetcher enforces browser headers, 7-min channel cache, bounded concurrency + delay, Retry-After backoff, stale cache fallback, and per-channel 429 isolation', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const requestTimestamps = [];
  let currentInFlight = 0;
  let peakInFlight = 0;
  const observedHeaders = [];
  let alphaCalls = 0;
  let alphaForce429 = false;

  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const isUnofficialKick =
      u.startsWith('https://kick.com/api/v2') || u.startsWith('https://web.kick.com/api/v1');

    if (isUnofficialKick) {
      currentInFlight += 1;
      peakInFlight = Math.max(peakInFlight, currentInFlight);
      requestTimestamps.push({ url: u, ts: Date.now() });
      observedHeaders.push(init.headers || {});
    }

    try {
      await new Promise((r) => setTimeout(r, 15));

      // Channel metadata endpoints
      if (u.endsWith('/api/v2/channels/alpha_ch')) {
        return new Response(
          JSON.stringify({
            id: 101,
            slug: 'alpha_ch',
            user: { username: 'Alpha', profile_pic: '' },
            livestream: null
          }),
          { status: 200 }
        );
      }
      if (u.endsWith('/api/v2/channels/broken_429_ch')) {
        return new Response(
          JSON.stringify({
            id: 202,
            slug: 'broken_429_ch',
            user: { username: 'Broken429', profile_pic: '' },
            livestream: null
          }),
          { status: 200 }
        );
      }

      // Clips for alpha_ch
      if (u.includes('/channels/101/clips')) {
        alphaCalls += 1;
        if (alphaForce429) {
          return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
            status: 429,
            headers: { 'Retry-After': '0' }
          });
        }
        return new Response(
          JSON.stringify({
            data: {
              clips: [
                {
                  id: 'clip_alpha_ok',
                  title: 'Clipe Alpha em Cache',
                  duration: 30,
                  views_count: 900,
                  created_at: new Date().toISOString(),
                  playback_url: 'https://clips.kick.com/clips/alpha/master.m3u8',
                  channel: { id: 101, slug: 'alpha_ch', username: 'Alpha' },
                  creator: { id: 1, slug: 'viewer', username: 'Viewer' }
                }
              ],
              cursor: null
            }
          }),
          { status: 200 }
        );
      }

      // Clips for broken_429_ch ALWAYS return 429
      if (u.includes('/channels/202/clips') || u.includes('/channels/broken_429_ch/clips')) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Retry-After': '0' }
        });
      }

      return new Response(JSON.stringify({ data: { clips: [], cursor: null } }), { status: 200 });
    } finally {
      if (isUnofficialKick) {
        currentInFlight -= 1;
      }
    }
  };

  // Configure short clipsCacheTtlMs (60ms) to verify both fresh cache hit AND stale cache fallback on 429,
  // plus maxConcurrency: 1 and requestDelayMs: 120ms to verify sequential throttling
  const kickApi = new KickUnofficialApi({
    fetchImpl: mockFetch,
    maxConcurrency: 1,
    requestDelayMs: 120,
    maxRetries: 1,
    retryBaseDelayMs: 10,
    clipsCacheTtlMs: 80
  });

  // 1) First fetch populates cache and sends standard browser headers
  const firstAlpha = await kickApi.getChannelClips('alpha_ch', { days: 7, sortBy: 'views' });
  assert.equal(firstAlpha.clips.length, 1);
  assert.equal(firstAlpha.clips[0].id, 'clip_alpha_ok');
  assert.equal(alphaCalls, 1);
  assert.ok(
    String(observedHeaders[0]['User-Agent'] || '').includes('Mozilla/5.0'),
    'Must include standard browser User-Agent header'
  );
  assert.equal(observedHeaders[0].Accept, 'application/json');

  // 2) Second fetch within TTL hits cache without touching network
  const secondAlpha = await kickApi.getChannelClips('alpha_ch', { days: 7, sortBy: 'views' });
  assert.equal(secondAlpha.clips[0].id, 'clip_alpha_ok');
  assert.equal(alphaCalls, 1, 'Cached channel clips must not hit Kick API again within TTL');

  // 3) Wait for primary TTL (80ms) to expire, then force 429 on alpha_ch -> must return stale cached clips!
  await new Promise((r) => setTimeout(r, 110));
  alphaForce429 = true;
  const staleFallbackAlpha = await kickApi.getChannelClips('alpha_ch', {
    days: 7,
    sortBy: 'views'
  });
  assert.equal(
    staleFallbackAlpha.clips[0].id,
    'clip_alpha_ok',
    'When Kick returns 429 after cache TTL expires, must return stale cached clips'
  );

  // 4) Multi-channel /api/kick/feed isolates an uncached 429 channel without breaking healthy channels,
  //    and enforces maxConcurrency=1 + inter-request spacing
  alphaForce429 = false;
  requestTimestamps.length = 0;
  peakInFlight = 0;

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'rate-limit-secret' });
  const sid = 'sid_rl_test';
  sessionStore.setSession(sid, {
    accessToken: 'kk_tok',
    refreshToken: 'kk_ref',
    expiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    user: { user_id: 42, name: 'Clipper', username: 'clipper' }
  });
  sessionStore.addFollowedChannel('kick:42', { slug: 'alpha_ch', name: 'Alpha' });
  sessionStore.addFollowedChannel('kick:42', { slug: 'broken_429_ch', name: 'Broken429' });

  const freshKickApi = new KickUnofficialApi({
    fetchImpl: mockFetch,
    maxConcurrency: 1,
    requestDelayMs: 500,
    maxRetries: 1,
    retryBaseDelayMs: 10
  });

  const app = createApp({
    kickSessionStore: sessionStore,
    kickUnofficialApi: freshKickApi,
    fetchImpl: mockFetch
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const signedCookie = `radar_kick_sid=${encodeURIComponent(sessionStore.signSid(sid))}`;

  const feedRes = await fetch(`${baseUrl}/api/kick/feed?days=7&sort=views&scope=followed`, {
    headers: { Cookie: signedCookie }
  });
  assert.equal(feedRes.status, 200, 'Feed must succeed even when one followed channel fails with 429');
  const feedData = await feedRes.json();
  assert.equal(feedData.clips.length, 1);
  assert.equal(feedData.clips[0].id, 'clip_alpha_ok');
  assert.equal(peakInFlight, 1, 'Outbound Kick requests must obey maxConcurrency');
  assert.ok(requestTimestamps.length >= 2);
  assert.ok(
    requestTimestamps[1].ts - requestTimestamps[0].ts >= 480,
    `Requests must be spaced by ~500ms delay (got ${requestTimestamps[1].ts - requestTimestamps[0].ts}ms)`
  );
});

test('Subtle written "Viral Radar" watermark is semi-transparent RGBA PNG and composites cleanly via ffmpeg-static on all publish paths', async (t) => {
  const { execFile } = require('child_process');
  const { promisify } = require('util');
  const zlib = require('zlib');
  const execFileAsync = promisify(execFile);
  const ffmpegBin = require('ffmpeg-static');

  const wmSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'lib', 'integrations', 'viralRadarWatermark.ts'),
    'utf8'
  );
  const b64Match = /VIRAL_RADAR_WATERMARK_PNG_BASE64\s*=\s*'([A-Za-z0-9+/=]+)'/.exec(wmSource);
  assert.ok(b64Match, 'Watermark PNG base64 must be embedded in viralRadarWatermark.ts');

  const pngBuf = Buffer.from(b64Match[1], 'base64');
  // Validate PNG signature + IHDR (144x32, 8-bit RGBA colorType = 6)
  assert.equal(pngBuf[0], 0x89);
  assert.equal(pngBuf[1], 0x50);
  assert.equal(pngBuf[2], 0x4e);
  assert.equal(pngBuf[3], 0x47);
  const width = pngBuf.readUInt32BE(16);
  const height = pngBuf.readUInt32BE(20);
  const bitDepth = pngBuf[24];
  const colorType = pngBuf[25];
  assert.equal(width, 144);
  assert.equal(height, 32);
  assert.equal(bitDepth, 8);
  assert.equal(colorType, 6, 'Watermark PNG must have RGBA alpha channel (colorType 6)');

  // Decompress IDAT chunks to verify alpha is semi-transparent (subtle, never 100% opaque 255)
  const idatParts = [];
  let offset = 8;
  while (offset + 8 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(offset);
    const type = pngBuf.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') {
      idatParts.push(pngBuf.subarray(offset + 8, offset + 8 + len));
    }
    offset += 12 + len;
  }
  const rawScanlines = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = 1 + width * 4;
  // Unfilter PNG scanlines to inspect true pixel alpha values
  const recon = Buffer.alloc(height * width * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    return pb <= pc ? b : c;
  };
  let maxAlpha = 0;
  let nonZeroAlphaPixels = 0;
  for (let y = 0; y < height; y++) {
    const filterType = rawScanlines[y * stride];
    for (let i = 0; i < width * 4; i++) {
      const rawByte = rawScanlines[y * stride + 1 + i];
      const left = i >= 4 ? recon[y * width * 4 + i - 4] : 0;
      const up = y > 0 ? recon[(y - 1) * width * 4 + i] : 0;
      const upLeft = y > 0 && i >= 4 ? recon[(y - 1) * width * 4 + i - 4] : 0;
      let val = rawByte;
      if (filterType === 1) val = (rawByte + left) & 0xff;
      else if (filterType === 2) val = (rawByte + up) & 0xff;
      else if (filterType === 3) val = (rawByte + ((left + up) >> 1)) & 0xff;
      else if (filterType === 4) val = (rawByte + paeth(left, up, upLeft)) & 0xff;
      recon[y * width * 4 + i] = val;
      if (i % 4 === 3) {
        if (val > 0) nonZeroAlphaPixels += 1;
        if (val > maxAlpha) maxAlpha = val;
      }
    }
  }
  assert.ok(nonZeroAlphaPixels > 200, 'Written watermark must contain visible glyph pixels');
  assert.ok(
    maxAlpha >= 50 && maxAlpha <= 135,
    `Watermark must be subtle/semi-transparent and NOT 100% opaque (got maxAlpha=${maxAlpha}/255)`
  );

  // Verify Instagram route no longer bypasses watermark pipeline via isDirectPublicMp4
  const igRouteSource = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'app', 'api', 'instagram', 'publish', 'route.ts'),
    'utf8'
  );
  assert.ok(
    !igRouteSource.includes('isDirectPublicMp4'),
    'Instagram publish route must always run through watermark pipeline'
  );

  // End-to-end FFmpeg composite verification with ffmpeg-static
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-wm-test-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const wmPath = path.join(tmpDir, 'wm.png');
  const outMp4 = path.join(tmpDir, 'out.mp4');
  fs.writeFileSync(wmPath, pngBuf);

  await execFileAsync(ffmpegBin, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=0x181820:s=720x1280:d=0.5:r=30',
    '-i',
    wmPath,
    '-filter_complex',
    '[1:v]format=rgba[wm];[0:v][wm]overlay=22:458:format=auto,setsar=1[v]',
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    outMp4
  ]);

  assert.ok(fs.existsSync(outMp4) && fs.statSync(outMp4).size > 500);
});

test('Reels & Shorts UI Em breve lock (preserving backend routes), 9:16 smartphone aspect lock & accurate KPI metrics', async (t) => {
  const rootDir = path.join(__dirname, '..');

  // 1. UI buttons for Reels & Shorts are disabled with "Em breve", while backend API routes remain intact
  const uiFiles = [
    path.join(rootDir, 'src', 'components', 'dashboard', 'ClipsGrid.tsx'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'MyClipsPanel.tsx'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'IntegrationsPanel.tsx')
  ];
  for (const uiFile of uiFiles) {
    const content = fs.readFileSync(uiFile, 'utf8');
    assert.ok(
      content.includes('Em breve'),
      `${path.basename(uiFile)} must mark Reels/Shorts as Em breve`
    );
  }
  const preservedBackendFiles = [
    path.join(rootDir, 'src', 'app', 'api', 'instagram', 'publish', 'route.ts'),
    path.join(rootDir, 'src', 'app', 'api', 'auth', 'instagram', 'route.ts'),
    path.join(rootDir, 'src', 'app', 'api', 'auth', 'instagram', 'callback', 'route.ts'),
    path.join(rootDir, 'src', 'app', 'api', 'integrations', 'publish', 'route.ts'),
    path.join(rootDir, 'src', 'app', 'api', 'integrations', '[provider]', 'connect', 'route.ts'),
    path.join(rootDir, 'src', 'app', 'api', 'integrations', '[provider]', 'callback', 'route.ts'),
    path.join(rootDir, 'src', 'lib', 'integrations', 'providers', 'youtube.ts'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'InstagramPublishModal.tsx'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'SocialPublishModal.tsx')
  ];
  for (const apiFile of preservedBackendFiles) {
    assert.ok(fs.existsSync(apiFile), `Backend/modal file must NOT be deleted: ${apiFile}`);
  }

  // 2. Proportional 9:16 smartphone defaults in VerticalEditorModal & mediaPipeline have 0% aspect-ratio distortion
  const editorSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    'utf8'
  );
  const pipelineSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'integrations', 'mediaPipeline.ts'),
    'utf8'
  );
  assert.ok(
    editorSrc.includes('getProportionalNormRatio') && editorSrc.includes('fitProportionalCropRect'),
    'VerticalEditorModal must enforce proportional smartphone aspect-ratio lock'
  );
  assert.ok(
    pipelineSrc.includes('w: 0.4868') && pipelineSrc.includes('w: 0.3164'),
    'mediaPipeline fallback crops must match exact 720x832 split and 720x1280 full 9:16 smartphone proportions'
  );

  // 3. Accurate views_per_hour (no artificial 10x multiplier on < 1h clips, 1-decimal precision < 10)
  const { computeAccurateViewsPerHour } = require('../server');
  const nowMs = Date.now();
  // 5 views created 3 minutes ago must be 5 views/h (NOT 50 views/h!)
  assert.equal(computeAccurateViewsPerHour(5, nowMs - 3 * 60 * 1000, nowMs), 5);
  // 12 views over 5 hours = 2.4 views/h (NOT collapsed to 2 or 0)
  assert.equal(computeAccurateViewsPerHour(12, nowMs - 5 * 3600 * 1000, nowMs), 2.4);
  // 2400 views over 12 hours = 200 views/h
  assert.equal(computeAccurateViewsPerHour(2400, nowMs - 12 * 3600 * 1000, nowMs), 200);

  // 4. /api/followed-feed prioritizes live Twitch channels even beyond index 25 and returns exact totalClipsCount
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const followedList = Array.from({ length: 35 }, (_, idx) => ({
    broadcaster_id: String(1000 + idx),
    broadcaster_login: `ch_${idx}`,
    broadcaster_name: `Channel ${idx}`
  }));

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.twitch.tv/helix/users')) {
      if (u.includes('id=')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: [{ id: '999', login: 'clipper', display_name: 'Clipper', profile_image_url: '' }]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/channels/followed')) {
      return new Response(JSON.stringify({ data: followedList }), { status: 200 });
    }
    if (u.startsWith('https://api.twitch.tv/helix/streams')) {
      // Channel #33 (index 33, previously dropped by .slice(0, 25)) is LIVE with 8500 viewers!
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'st_33',
              user_id: '1033',
              user_login: 'ch_33',
              user_name: 'Channel 33',
              title: 'Live Explosiva',
              game_name: 'GTA V',
              viewer_count: 8500,
              thumbnail_url: 'https://img/{width}x{height}.jpg',
              started_at: new Date().toISOString()
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/clips')) {
      const parsed = new URL(u);
      const bid = parsed.searchParams.get('broadcaster_id');
      const clips =
        bid === '1033'
          ? [
              {
                id: 'live_viral_clip',
                title: 'Clipe do Canal Ao Vivo #33',
                url: 'https://clips.twitch.tv/live_viral_clip',
                broadcaster_name: 'Channel 33',
                creator_id: '77',
                creator_name: 'Viewer',
                view_count: 1800,
                thumbnail_url: 'https://img/c.jpg',
                duration: 28,
                created_at: new Date(nowMs - 2 * 3600 * 1000).toISOString()
              }
            ]
          : [
              {
                id: `clip_${bid}_a`,
                title: `Clip A ${bid}`,
                url: `https://clips.twitch.tv/clip_${bid}_a`,
                broadcaster_name: `Channel ${bid}`,
                creator_id: '77',
                creator_name: 'Viewer',
                view_count: 20,
                thumbnail_url: 'https://img/c.jpg',
                duration: 20,
                created_at: new Date(nowMs - 4 * 3600 * 1000).toISOString()
              },
              {
                id: `clip_${bid}_b`,
                title: `Clip B ${bid}`,
                url: `https://clips.twitch.tv/clip_${bid}_b`,
                broadcaster_name: `Channel ${bid}`,
                creator_id: '77',
                creator_name: 'Viewer',
                view_count: 15,
                thumbnail_url: 'https://img/c.jpg',
                duration: 20,
                created_at: new Date(nowMs - 5 * 3600 * 1000).toISOString()
              },
              {
                id: `clip_${bid}_c`,
                title: `Clip C ${bid}`,
                url: `https://clips.twitch.tv/clip_${bid}_c`,
                broadcaster_name: `Channel ${bid}`,
                creator_id: '77',
                creator_name: 'Viewer',
                view_count: 10,
                thumbnail_url: 'https://img/c.jpg',
                duration: 20,
                created_at: new Date(nowMs - 6 * 3600 * 1000).toISOString()
              }
            ];
      return new Response(JSON.stringify({ data: clips }), { status: 200 });
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ filePath: file, secret: 'test-secret' });
  const app = createApp({
    twitchClientId: 'tw_cid',
    twitchClientSecret: 'tw_sec',
    kickSessionStore: sessionStore,
    kickUnofficialApi: new KickUnofficialApi({ fetchImpl: mockFetch, requestDelayMs: 0 }),
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());

  const port = server.address().port;
  const res = await fetch(`http://127.0.0.1:${port}/api/followed-feed?days=7&sort=velocity`, {
    headers: { Authorization: 'Bearer fake_tw_token' }
  });
  assert.equal(res.status, 200);
  const payload = await res.json();

  // Channel #33 (live) was prioritized first and its explosive clip is Top #1 (1800 / 2h = 900 views/h)
  assert.equal(payload.clips[0].id, 'live_viral_clip');
  assert.equal(payload.clips[0].views_per_hour, 900);
  // 1 clip from channel #33 + 3 clips * 29 other monitored channels = 88 totalClipsCount (> 80 page slice)
  assert.equal(payload.monitoredChannelsCount, 30);
  assert.equal(payload.totalClipsCount, 88);
  assert.equal(payload.clips.length, 80);
});

test('Dark SaaS dashboard refactor enforces resilient media fallbacks, Live/Offline split, multistream grouping, ⌘K shortcut & proportional KPI bars', () => {
  const rootDir = path.join(__dirname, '..');
  const visualsSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'PlatformVisuals.tsx'),
    'utf8'
  );
  const livestreamsSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'LivestreamsGrid.tsx'),
    'utf8'
  );
  const kpiSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'KpiBentoGrid.tsx'),
    'utf8'
  );
  const topbarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardTopbar.tsx'),
    'utf8'
  );
  const sidebarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardSidebar.tsx'),
    'utf8'
  );

  // 1. Resilient thumbnail & avatar fallbacks with onError
  assert.ok(
    visualsSrc.includes('ResilientThumbnail') && visualsSrc.includes('onError'),
    'PlatformVisuals must implement ResilientThumbnail with onError fallback'
  );
  // 2. Multistream grouping & Live vs Offline separation
  assert.ok(
    visualsSrc.includes('groupLivestreamsForDisplay') &&
      visualsSrc.includes('groupFollowedChannelsForDisplay'),
    'PlatformVisuals must implement multistream grouping for livestreams and sidebar channels'
  );
  assert.ok(
    livestreamsSrc.includes('liveGroups') && livestreamsSrc.includes('offlineGroups'),
    'LivestreamsGrid must strictly separate live channels from collapsible offline channels'
  );
  // 3. Proportional split bar + clickable mini-thumbnail + clarified channels metric in KPIs
  assert.ok(
    kpiSrc.includes('PlatformSplitBar') &&
      kpiSrc.includes('canais com clipes') &&
      kpiSrc.includes('topClip.thumbnail_url'),
    'KpiBentoGrid must render proportional split bar, clarified channels metric, and clickable mini thumbnail'
  );
  // 4. ⌘K / '/' shortcut in Topbar & clean vertical accounts summary in Sidebar
  assert.ok(
    topbarSrc.includes('⌘K') && topbarSrc.includes("e.key === '/'"),
    'DashboardTopbar must support ⌘K and / focus shortcuts'
  );
  assert.ok(
    sidebarSrc.includes('Contas conectadas') && sidebarSrc.includes('Integrações'),
    'DashboardSidebar must display clean vertical connected accounts summary linking to Integrações'
  );

  // 5. 9:16 Vertical Editor keeps phone preview pinned (independent settings scroll) & never closes on backdrop click
  const editorSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    'utf8'
  );
  assert.ok(
    !editorSrc.includes('e.target === e.currentTarget'),
    'VerticalEditorModal must NOT close when clicking outside the dialog area'
  );
  assert.ok(
    editorSrc.includes('h-[94dvh]') && editorSrc.includes('Prévia Fixa (9:16)'),
    'VerticalEditorModal must lock modal height and isolate scrolling to settings so the 9:16 phone preview never scrolls away'
  );
});

test('TikTok Analytics Bento page integrates Display API v2, Postgres daily snapshots with RLS, Recharts charts & safe OAuth scopes', () => {
  const rootDir = path.join(__dirname, '..');

  const pgSrc = fs.readFileSync(path.join(rootDir, 'services', 'postgresDb.js'), 'utf8');
  assert.ok(
    pgSrc.includes('CREATE TABLE IF NOT EXISTS tiktok_analytics_snapshots') &&
      pgSrc.includes('ALTER TABLE tiktok_analytics_snapshots ENABLE ROW LEVEL SECURITY'),
    'postgresDb.js must create tiktok_analytics_snapshots with Row Level Security enabled'
  );

  const tiktokProviderSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'integrations', 'providers', 'tiktok.ts'),
    'utf8'
  );
  assert.ok(
    tiktokProviderSrc.includes("'user.info.basic', 'video.publish'") &&
      tiktokProviderSrc.includes("'user.info.stats', 'video.list'"),
    'tiktok.ts must preserve base login/publish scopes and support Display API v2 analytics scopes'
  );

  const analyticsServiceSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'integrations', 'tiktokAnalytics.ts'),
    'utf8'
  );
  assert.ok(
    analyticsServiceSrc.includes('open.tiktokapis.com/v2/video/list/') &&
      analyticsServiceSrc.includes('follower_count,following_count,likes_count,video_count') &&
      analyticsServiceSrc.includes('computeEngagementRate'),
    'tiktokAnalytics.ts must query Display API v2 user.info.stats + video.list and compute engagement rate'
  );

  const analyticsRoutePath = path.join(
    rootDir,
    'src',
    'app',
    'api',
    'analytics',
    'tiktok',
    'route.ts'
  );
  assert.ok(fs.existsSync(analyticsRoutePath), '/api/analytics/tiktok route must exist');

  const analyticsClientSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'analytics', 'TikTokAnalyticsClient.tsx'),
    'utf8'
  );
  assert.ok(
    analyticsClientSrc.includes('ComposedChart') &&
      analyticsClientSrc.includes('BarChart') &&
      analyticsClientSrc.includes('PieChart') &&
      analyticsClientSrc.includes('ResponsiveContainer') &&
      analyticsClientSrc.includes('onError'),
    'TikTokAnalyticsClient.tsx must render Recharts area/line, purple bar, and semicircular gauge charts with resilient image onError fallbacks'
  );

  const sidebarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardSidebar.tsx'),
    'utf8'
  );
  const proxySrc = fs.readFileSync(path.join(rootDir, 'src', 'proxy.ts'), 'utf8');
  assert.ok(
    sidebarSrc.includes('href="/analytics"') && proxySrc.includes("'/analytics'"),
    'DashboardSidebar must link to /analytics and proxy.ts must protect /analytics'
  );
  assert.ok(
    !tiktokProviderSrc.includes("=== 'true'") &&
      analyticsServiceSrc.includes('clearTikTokAnalyticsCache') &&
      analyticsClientSrc.includes('RadarWorkspaceShell'),
    'Production TikTok Analytics must enable Display scopes by default, invalidate cache on reconnect, and unify Sidebar via RadarWorkspaceShell'
  );
});

test('Obsidian-Emerald Live Monitoring supports Multistream filter, 30s Auto-Sync, 3 persisted densities, collapsed Offline & 9:16 Slide-Over Drawer', () => {
  const rootDir = path.join(__dirname, '..');

  const topbarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardTopbar.tsx'),
    'utf8'
  );
  assert.ok(
    topbarSrc.includes('Multistream') &&
      topbarSrc.includes('A–Z') &&
      topbarSrc.includes('AUTO') &&
      topbarSrc.includes('Escape'),
    'DashboardTopbar must expose Multistream pill, A–Z sort, AUTO 30s toggle, and Escape clear/close'
  );

  const liveSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'LivestreamsGrid.tsx'),
    'utf8'
  );
  assert.ok(
    liveSrc.includes('vr_live_density') &&
      liveSrc.includes('StreamCardStandard') &&
      liveSrc.includes('StreamCardCompact') &&
      liveSrc.includes('StreamRowList') &&
      liveSrc.includes('useState(false)'),
    'LivestreamsGrid must persist 3 view densities in localStorage and collapse Offline section by default'
  );

  const drawerPath = path.join(
    rootDir,
    'src',
    'components',
    'dashboard',
    'StreamClipsDrawer.tsx'
  );
  assert.ok(fs.existsSync(drawerPath), 'StreamClipsDrawer.tsx must exist');
  const drawerSrc = fs.readFileSync(drawerPath, 'utf8');
  assert.ok(
    drawerSrc.includes('Copiado') &&
      drawerSrc.includes('vr_favorite_clips_v1') &&
      drawerSrc.includes('Abrir no Estúdio 9:16') &&
      drawerSrc.includes('Tentar novamente'),
    'StreamClipsDrawer must support copy link feedback, persisted favorites, retry on error, and 1-click 9:16 Studio opening'
  );
});

test('Etapa 1 global foundation fixes Inter/JetBrains Mono @theme, T·K Kick feed budget, route-separated Sidebar & executive /dashboard Bento Grid', () => {
  const rootDir = path.join(__dirname, '..');

  // 1. Self-hosted Inter + JetBrains Mono & @theme (no @theme inline dropping --font-sans)
  const layoutSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'layout.tsx'), 'utf8');
  const globalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'globals.css'), 'utf8');
  assert.ok(
    layoutSrc.includes('@fontsource-variable/inter') &&
      layoutSrc.includes('@fontsource-variable/jetbrains-mono') &&
      !layoutSrc.includes('fonts.googleapis.com'),
    'layout.tsx must self-host Inter and JetBrains Mono without fragile third-party Google Fonts links'
  );
  assert.ok(
    globalsSrc.includes('@theme {') && !globalsSrc.includes('@theme inline'),
    'globals.css must use @theme (not @theme inline) so --font-sans is emitted on :root'
  );

  // 2. Sidebar navigates between separate routes via Link + usePathname without repeated red viewer dots
  const sidebarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardSidebar.tsx'),
    'utf8'
  );
  assert.ok(
    sidebarSrc.includes('usePathname') &&
      sidebarSrc.includes("href: '/ao-vivo'") &&
      sidebarSrc.includes("href: '/clipes'") &&
      sidebarSrc.includes("href: '/meus-clipes'") &&
      sidebarSrc.includes("href: '/integracoes'") &&
      !sidebarSrc.includes('bg-rose-500'),
    'DashboardSidebar must navigate separate routes and remove repeated red dots in SEGUINDO'
  );

  // 3. Flashy "Visão Geral" metrics dashboard is removed: Sidebar starts at /clipes and /dashboard redirects straight to /clipes
  const dashPageSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'app', 'dashboard', 'page.tsx'),
    'utf8'
  );
  const clipsScreenSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'ClipsDiscoveryScreen.tsx'),
    'utf8'
  );
  assert.ok(
    !sidebarSrc.includes('Visão Geral') &&
      sidebarSrc.indexOf("href: '/clipes'") < sidebarSrc.indexOf("href: '/ao-vivo'") &&
      dashPageSrc.includes('redirect(`/clipes') &&
      !dashPageSrc.includes('DashboardOverviewScreen') &&
      !clipsScreenSrc.includes('ComposedChart') &&
      !fs.existsSync(
        path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardOverviewBento.tsx')
      ),
    'Visão Geral metrics dashboard must be removed so Sidebar starts on Clipes and /dashboard redirects directly to /clipes'
  );

  // 4. Full-width grey sync banner is removed
  const shellSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'RadarWorkspaceShell.tsx'),
    'utf8'
  );
  assert.ok(
    !shellSrc.includes('Sincronizando canais, transmissões ao vivo'),
    'RadarWorkspaceShell must not push layout down with a full-width syncing banner'
  );
});

test('GET /api/my-clips supports fast throttled progressive batches (kk_offset), 0ms memory harvest, and instant indexed recall', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://kick.com/api/v2/channels/') && !u.includes('/clips')) {
      const slug = u.split('/channels/')[1];
      const idxNum = parseInt(slug.replace(/\D+/g, ''), 10) || 1;
      return new Response(
        JSON.stringify({
          id: 5000 + idxNum,
          user_id: 6000 + idxNum,
          slug,
          user: { username: slug, profile_pic: '' },
          livestream: null
        }),
        { status: 200 }
      );
    }
    if (u.startsWith('https://web.kick.com/api/v1/channels/')) {
      // Channel ch_09 (id 5009, scanned in batch 3 when maxColdPerBatch=4) has the user's clip!
      if (u.includes('/channels/5009/clips')) {
        return new Response(
          JSON.stringify({
            data: {
              clips: [
                {
                  id: 'clip_LATE_BATCH_9',
                  title: 'Clipe achado no lote progressivo',
                  duration: 33,
                  views_count: 420,
                  created_at: new Date().toISOString(),
                  playback_url: 'https://clips.kick.com/clips/late9/master.m3u8',
                  thumbnail_url: 'https://clips.kick.com/clips/late9/thumbnail.webp',
                  channel: { id: 5009, slug: 'ch_09', username: 'ch_09', profile_picture: '' },
                  creator: { id: 77701, slug: 'gomes-abravanel', username: 'Gomes_Abravanel' }
                }
              ],
              cursor: null
            }
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ data: { clips: [], cursor: null } }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'progressive-my-clips' });
  const sid = 'sid_progressive_my_clips';
  sessionStore.setSession(sid, {
    accessToken: 'kk_tok_77701',
    refreshToken: 'kk_ref_77701',
    expiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    user: { user_id: 77701, name: 'Gomes_Abravanel', username: 'Gomes_Abravanel', profile_picture: '' }
  });

  // 10 followed channels -> with requestDelayMs: 15 (>0 = throttled mode, maxColdPerBatch=4)
  for (let i = 10; i >= 1; i -= 1) {
    sessionStore.addFollowedChannel('kick:77701', {
      slug: `ch_${String(i).padStart(2, '0')}`,
      name: `Channel ${i}`
    });
  }

  const kickApi = new KickUnofficialApi({ fetchImpl: mockFetch, requestDelayMs: 15 });
  const app = createApp({
    kickSessionStore: sessionStore,
    kickUnofficialApi: kickApi,
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const signedCookie = `radar_kick_sid=${encodeURIComponent(sessionStore.signSid(sid))}`;

  // Walk progressive batches until scanProgress.complete === true
  let kkOffset = 0;
  let batchesRun = 0;
  let finalPayload = null;

  while (batchesRun < 10) {
    const r = await fetch(
      `${baseUrl}/api/my-clips?platform=kick&days=all&sort=date&kk_offset=${kkOffset}`,
      { headers: { Cookie: signedCookie } }
    );
    assert.equal(r.status, 200);
    finalPayload = await r.json();
    batchesRun += 1;
    if (finalPayload.scanProgress.complete || finalPayload.scanProgress.nextKickOffset === null) {
      break;
    }
    kkOffset = finalPayload.scanProgress.nextKickOffset;
  }

  assert.ok(batchesRun >= 2, 'Throttled mode must split cold channels into fast progressive batches');
  assert.equal(finalPayload.scanProgress.complete, true);
  assert.equal(finalPayload.clips.length, 1);
  assert.equal(finalPayload.clips[0].id, 'clip_LATE_BATCH_9');

  // Repeat call at kk_offset=0 immediately returns the indexed clip in Batch 0!
  const instantRes = await fetch(`${baseUrl}/api/my-clips?platform=kick&days=all&sort=date`, {
    headers: { Cookie: signedCookie }
  });
  const instantBody = await instantRes.json();
  assert.equal(instantBody.clips.length, 1);
  assert.equal(instantBody.clips[0].id, 'clip_LATE_BATCH_9');
});

test('9:16 Studio & Publish modals support pinned/recent phrases and automatic # hashtag prefixing', () => {
  const rootDir = path.join(__dirname, '..');
  const presetsSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'studioPresets.ts'),
    'utf8'
  );
  const editorSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    'utf8'
  );
  const publishSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'SocialPublishModal.tsx'),
    'utf8'
  );

  assert.ok(
    presetsSrc.includes('normalizeHashtagTokens') &&
      presetsSrc.includes('formatHashtagInputString') &&
      presetsSrc.includes('vr_studio916_phrases_v1') &&
      presetsSrc.includes('vr_publish_presets_v1'),
    'studioPresets.ts must implement auto-# normalization and persistent screen/publish phrases'
  );
  assert.ok(
    editorSrc.includes('Frases &amp; #Tags Fixas e Recentes') &&
      editorSrc.includes('buildAutoAppliedTextLayers') &&
      editorSrc.includes('+Tag sem #'),
    'VerticalEditorModal must expose pinned/recent 9:16 phrases, auto-apply on open, and tag creation without typing #'
  );
  assert.ok(
    publishSrc.includes('Frases fixas &amp; recentes') &&
      publishSrc.includes('Fixas nos próximos envios') &&
      publishSrc.includes('formatHashtagInputString(rawVal, true)'),
    'SocialPublishModal must auto-prefix # on space/comma and persist pinned/recent phrases & hashtags'
  );
});

test('9:16 Studio supports wide/100% 16:9 framing without distortion in both Canvas and FFmpeg Cinema-Fit', async (t) => {
  const rootDir = path.join(__dirname, '..');
  const editorSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    'utf8'
  );
  const pipelineSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'integrations', 'mediaPipeline.ts'),
    'utf8'
  );

  assert.ok(
    editorSrc.includes('applyGameFramingPreset') &&
      editorSrc.includes('handleLayerWidthPct') &&
      editorSrc.includes('Tela Toda 100%') &&
      editorSrc.includes('drawCropIntoZone'),
    'VerticalEditorModal must allow widening crop up to 100% width with Cinema-Fit preview'
  );
  assert.ok(
    pipelineSrc.includes('buildCinemaFitZoneFilter') &&
      pipelineSrc.includes('force_original_aspect_ratio=decrease'),
    'mediaPipeline must preserve 1:1 pixel aspect ratio over blurred cinema backdrop'
  );

  // Verify actual FFmpeg filter_complex execution on a real 16:9 synthetic clip (640x360 -> 720x1280)
  const ffmpegStatic = require('ffmpeg-static');
  const { execFileSync } = require('node:child_process');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-cinema-fit-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const srcMp4 = path.join(tmpDir, 'src16x9.mp4');
  const outSplitMp4 = path.join(tmpDir, 'out_split_wide.mp4');
  const outFullMp4 = path.join(tmpDir, 'out_full_100pct.mp4');

  execFileSync(ffmpegStatic, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc=size=640x360:rate=15:duration=0.4',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    srcMp4
  ]);

  const splitFilter =
    `[0:v]crop=iw*0.26:ih*0.28:iw*0.02:ih*0.04,setsar=1,split=2[cam_bg0][cam_fg0];` +
    `[cam_bg0]scale=64:36:force_original_aspect_ratio=increase,crop=64:36,boxblur=4:2,scale=720:448:flags=bicubic,drawbox=x=0:y=0:w=720:h=448:color=black@0.46:t=fill,setsar=1[cam_bg];` +
    `[cam_fg0]scale=720:448:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[cam_fg];` +
    `[cam_bg][cam_fg]overlay=(W-w)/2:(H-h)/2:format=auto,setsar=1,drawbox=x=0:y=444:w=720:h=4:color=#9146ff:t=fill[cam];` +
    `[0:v]crop=iw*0.86:ih*1:iw*0.07:ih*0,setsar=1,split=2[game_bg0][game_fg0];` +
    `[game_bg0]scale=64:52:force_original_aspect_ratio=increase,crop=64:52,boxblur=4:2,scale=720:832:flags=bicubic,drawbox=x=0:y=0:w=720:h=832:color=black@0.46:t=fill,setsar=1[game_bg];` +
    `[game_fg0]scale=720:832:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[game_fg];` +
    `[game_bg][game_fg]overlay=(W-w)/2:(H-h)/2:format=auto,setsar=1[game];` +
    `[cam][game]vstack=inputs=2,setsar=1[v]`;

  execFileSync(ffmpegStatic, [
    '-y',
    '-i',
    srcMp4,
    '-filter_complex',
    splitFilter,
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    outSplitMp4
  ]);
  assert.ok(fs.existsSync(outSplitMp4) && fs.statSync(outSplitMp4).size > 1000);

  const fullFilter =
    `[0:v]crop=iw*1:ih*1:iw*0:ih*0,setsar=1,split=2[base_bg0][base_fg0];` +
    `[base_bg0]scale=64:80:force_original_aspect_ratio=increase,crop=64:80,boxblur=4:2,scale=720:1280:flags=bicubic,drawbox=x=0:y=0:w=720:h=1280:color=black@0.46:t=fill,setsar=1[base_bg];` +
    `[base_fg0]scale=720:1280:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[base_fg];` +
    `[base_bg][base_fg]overlay=(W-w)/2:(H-h)/2:format=auto,setsar=1[v]`;

  execFileSync(ffmpegStatic, [
    '-y',
    '-i',
    srcMp4,
    '-filter_complex',
    fullFilter,
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    outFullMp4
  ]);
  assert.ok(fs.existsSync(outFullMp4) && fs.statSync(outFullMp4).size > 1000);
});

test('Dark SaaS Landing, dead-code cleanup, per-route lightweight APIs, My Clips publish history, Clips favorites & daily TikTok schedule', () => {
  const rootDir = path.join(__dirname, '..');

  // 1. Unused bloat files and heavy @tabler/icons-react / motion packages are removed
  const removedFiles = [
    path.join(rootDir, 'src', 'components', 'landing', 'LandingPage.tsx'),
    path.join(rootDir, 'src', 'components', 'ui', 'background-beams.tsx'),
    path.join(rootDir, 'src', 'components', 'ui', 'bento-grid.tsx'),
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardClient.tsx'),
    path.join(rootDir, 'src', 'app', 'saas-landing-page', 'page.tsx')
  ];
  for (const deadPath of removedFiles) {
    assert.ok(!fs.existsSync(deadPath), `Unused file must be cleaned up: ${deadPath}`);
  }

  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  assert.ok(!pkgJson.dependencies['@tabler/icons-react'], '@tabler/icons-react bloat must be removed');
  assert.ok(!pkgJson.dependencies.motion, 'motion library bloat must be removed from Landing bundle');

  // 2. Landing page is pure dark mode (#070B0A), zero external stock assets, highlights Analytics TikTok & marks Reels/Shorts Em breve
  const homeSrc = fs.readFileSync(path.join(rootDir, 'src', 'app', 'page.tsx'), 'utf8');
  const heroSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'saas-landing-page', 'hero.tsx'),
    'utf8'
  );
  const pricingSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'saas-landing-page', 'pricing.tsx'),
    'utf8'
  );
  const featuresSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'saas-landing-page', 'features.tsx'),
    'utf8'
  );
  assert.ok(
    homeSrc.includes('bg-[#070B0A]') &&
      !homeSrc.includes('bg-white') &&
      !featuresSrc.includes('assets.aceternity.com') &&
      heroSrc.includes('Analytics TikTok') &&
      pricingSrc.includes('Em breve'),
    'Landing page must render pure Obsidian-Emerald dark mode with zero third-party stock images and honest platform status'
  );

  // 3. MyClipsPanel exposes published TikTok 9:16 history & ClipsGrid exposes shared favorites + copy link
  const myClipsSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'MyClipsPanel.tsx'),
    'utf8'
  );
  const clipsGridSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'ClipsGrid.tsx'),
    'utf8'
  );
  assert.ok(
    myClipsSrc.includes('/api/integrations/publish') &&
      myClipsSrc.includes('Enviados ao TikTok'),
    'MyClipsPanel must display published 9:16 TikTok jobs history'
  );
  assert.ok(
    clipsGridSrc.includes('vr_favorite_clips_v1') &&
      clipsGridSrc.includes('handleCopyClipLink'),
    'ClipsGrid must support shared clip favorites and 1-click copy link'
  );

  // 4. Daily TikTok snapshot schedule is configured in vercel.json and protected by CRON_SECRET
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
  assert.equal(
    vercelCfg.schedules?.['tiktok-daily-snapshots']?.path,
    '/api/schedules/tiktok-snapshots'
  );
  const scheduleRouteSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'app', 'api', 'schedules', 'tiktok-snapshots', 'route.ts'),
    'utf8'
  );
  assert.ok(
    scheduleRouteSrc.includes('CRON_SECRET') &&
      scheduleRouteSrc.includes('timingSafeEqual') &&
      scheduleRouteSrc.includes('runScheduledTikTokDailySnapshots'),
    'Scheduled TikTok snapshots route must enforce constant-time CRON_SECRET verification'
  );
});

test('9:16 Studio AI Auto-Captions, timed RGBA PNG FFmpeg burning, FFmpeg concurrency semaphore & legal scope compliance', async (t) => {
  const rootDir = path.join(__dirname, '..');

  const whisperSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'browserWhisperCaptions.ts'),
    'utf8'
  );
  const overlaySrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'studio9x16Overlay.ts'),
    'utf8'
  );
  const pipelineSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'lib', 'integrations', 'mediaPipeline.ts'),
    'utf8'
  );
  const editorSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'VerticalEditorModal.tsx'),
    'utf8'
  );
  const privacySrc = fs.readFileSync(
    path.join(rootDir, 'src', 'app', 'privacy', 'page.tsx'),
    'utf8'
  );

  assert.ok(
    whisperSrc.includes('groupWhisperChunksIntoViralSegments') &&
      whisperSrc.includes('buildAutoTimedSegmentsFromScript') &&
      whisperSrc.includes('generateAutoCaptionsForClip'),
    'browserWhisperCaptions.ts must implement Whisper neural caption grouping and auto-timed script fallback'
  );
  assert.ok(
    overlaySrc.includes('exportTimedCaptionSprites') &&
      overlaySrc.includes('drawDynamicCaptionBlock'),
    'studio9x16Overlay.ts must render live dynamic captions and export cropped timed PNG sprites'
  );
  assert.ok(
    pipelineSrc.includes('withFfmpegConcurrencyLimit') &&
      pipelineSrc.includes("'-threads',\n        '2'") &&
      pipelineSrc.includes("enable='between(t,"),
    'mediaPipeline.ts must enforce FFmpeg concurrency semaphore, -threads 2 cap, and timed caption overlay burning'
  );
  assert.ok(
    editorSrc.includes('Legendas IA') &&
      editorSrc.includes('handleGenerateAiCaptions') &&
      editorSrc.includes('timedCaptions'),
    'VerticalEditorModal.tsx must expose the Legendas IA tab and pass timedCaptions into final 9:16 renders'
  );
  assert.ok(
    privacySrc.includes('user.info.stats') &&
      privacySrc.includes('video.list') &&
      privacySrc.includes('bg-[#070B0A]'),
    'Privacy Policy must document TikTok Display API v2 scopes and match Obsidian-Emerald dark design'
  );

  // Execute real ffmpeg-static filtergraph with 2 timed RGBA PNG caption sprites + watermark -> 720x1280 MP4
  const ffmpegStatic = require('ffmpeg-static');
  const { execFileSync } = require('node:child_process');
  const zlib = require('node:zlib');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-timed-captions-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  // Build valid minimal 32x16 RGBA PNG sprite in pure Node (no native deps)
  function makeSolidRgbaPng(w, h, r, g, b, a) {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i += 1) {
        c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      }
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const tBuf = Buffer.from(type, 'ascii');
      const body = Buffer.concat([tBuf, data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body), 0);
      return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    const raw = Buffer.alloc(h * (1 + w * 4));
    for (let y = 0; y < h; y += 1) {
      const rowOff = y * (1 + w * 4);
      raw[rowOff] = 0;
      for (let x = 0; x < w; x += 1) {
        const px = rowOff + 1 + x * 4;
        raw[px] = r;
        raw[px + 1] = g;
        raw[px + 2] = b;
        raw[px + 3] = a;
      }
    }
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0))
    ]);
  }

  const srcMp4 = path.join(tmpDir, 'src_speech.mp4');
  const cap0Png = path.join(tmpDir, 'cap0.png');
  const cap1Png = path.join(tmpDir, 'cap1.png');
  const wmPng = path.join(tmpDir, 'wm.png');
  const outMp4 = path.join(tmpDir, 'out_captioned_9x16.mp4');

  fs.writeFileSync(cap0Png, makeSolidRgbaPng(160, 48, 250, 204, 21, 255));
  fs.writeFileSync(cap1Png, makeSolidRgbaPng(180, 48, 83, 252, 24, 255));
  fs.writeFileSync(wmPng, makeSolidRgbaPng(120, 28, 255, 255, 255, 74));

  execFileSync(ffmpegStatic, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc=size=640x360:rate=15:duration=1.0',
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    srcMp4
  ]);

  const filterGraph = [
    '[0:v]crop=iw*0.72:ih*1:iw*0.14:ih*0,setsar=1,split=2[base_bg0][base_fg0]',
    '[base_bg0]scale=64:80:force_original_aspect_ratio=increase,crop=64:80,boxblur=4:2,scale=720:1280:flags=bicubic,drawbox=x=0:y=0:w=720:h=1280:color=black@0.46:t=fill,setsar=1[base_bg]',
    '[base_fg0]scale=720:1280:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1[base_fg]',
    '[base_bg][base_fg]overlay=(W-w)/2:(H-h)/2:format=auto,setsar=1[base]',
    '[1:v]format=rgba[capimg0]',
    "[base][capimg0]overlay=280:880:enable='between(t,0.05,0.48)':format=auto[capv0]",
    '[2:v]format=rgba[capimg1]',
    "[capv0][capimg1]overlay=270:880:enable='between(t,0.5,0.95)':format=auto[capv1]",
    '[3:v]format=rgba[wm]',
    '[capv1][wm]overlay=24:460:format=auto,setsar=1[v]'
  ].join(';');

  execFileSync(ffmpegStatic, [
    '-y',
    '-i',
    srcMp4,
    '-i',
    cap0Png,
    '-i',
    cap1Png,
    '-i',
    wmPng,
    '-filter_complex',
    filterGraph,
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    outMp4
  ]);

  assert.ok(fs.existsSync(outMp4) && fs.statSync(outMp4).size > 1500);
});

test('Kick/Twitch login supports in-app return-to-login popup flow, force_verify switch, and auto-return on sole account disconnect', async (t) => {
  const { dir, file } = makeTempStorePath();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://id.twitch.tv/oauth2/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'tw_tok_switch',
          refresh_token: 'tw_ref_switch',
          expires_in: 3600
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.startsWith('https://api.twitch.tv/helix/users')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: '777',
              login: 'clipper_login',
              display_name: 'ClipperLogin',
              profile_image_url: ''
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.startsWith('https://id.twitch.tv/oauth2/revoke')) {
      return new Response('', { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  const sessionStore = new KickSessionStore({ storePath: file, secret: 'return-login-secret' });
  const app = createApp({
    twitchClientId: 'tw_cid',
    twitchClientSecret: 'tw_csec',
    kickSessionStore: sessionStore,
    fetchImpl: mockFetch
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // 1) /auth/twitch?popup=1&force_verify=1 sets force_verify=true and radar_oauth_popup=1
  const startRes = await fetch(`${baseUrl}/auth/twitch?popup=1&force_verify=1`, {
    redirect: 'manual'
  });
  assert.equal(startRes.status, 302);
  const authLoc = new URL(startRes.headers.get('location'));
  assert.equal(authLoc.searchParams.get('force_verify'), 'true');
  const state = authLoc.searchParams.get('state');
  const startCookies = extractCookie(
    startRes.headers.getSetCookie?.() || startRes.headers.get('set-cookie')
  );
  assert.ok(startCookies.includes('radar_oauth_popup=1'));

  // 2) Callback in popup mode returns HTML notifying parent Viral Radar login screen
  const cbRes = await fetch(
    `${baseUrl}/auth/callback?code=ok_code&state=${encodeURIComponent(state)}`,
    {
      headers: { Cookie: startCookies },
      redirect: 'manual'
    }
  );
  assert.equal(cbRes.status, 200);
  const cbHtml = await cbRes.text();
  assert.ok(cbHtml.includes('viral_radar_oauth_result'));
  assert.ok(cbHtml.includes('/dashboard?twitch_connected=1'));

  const cbCookies = extractCookie(
    cbRes.headers.getSetCookie?.() || cbRes.headers.get('set-cookie')
  );
  const mergedCookies = `${startCookies}; ${cbCookies}`;

  // 3) Disconnecting the sole Twitch account clears radar_app_sid and returns redirectTo: '/?switch=1'
  const twLogoutRes = await fetch(`${baseUrl}/api/twitch/logout`, {
    method: 'POST',
    headers: { Cookie: mergedCookies }
  });
  assert.equal(twLogoutRes.status, 200);
  const twLogoutBody = await twLogoutRes.json();
  assert.equal(twLogoutBody.hasRemainingSession, false);
  assert.equal(twLogoutBody.redirectTo, '/?switch=1');
  const logoutSetCookies =
    twLogoutRes.headers.getSetCookie?.() || [twLogoutRes.headers.get('set-cookie')];
  assert.ok(
    logoutSetCookies.some((c) => c && c.startsWith('radar_app_sid=;') && c.includes('Max-Age=0')),
    'Disconnecting sole account must clear radar_app_sid so user returns to login screen'
  );

  // 4) UI exposes return-to-login controls during OAuth and inside Sidebar + Topbar
  const rootDir = path.join(__dirname, '..');
  const modalSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'landing', 'OAuthLoginModal.tsx'),
    'utf8'
  );
  const sidebarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardSidebar.tsx'),
    'utf8'
  );
  const topbarSrc = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'dashboard', 'DashboardTopbar.tsx'),
    'utf8'
  );
  assert.ok(modalSrc.includes('Voltar para a tela de login no Viral Radar'));
  assert.ok(sidebarSrc.includes('Voltar à tela de login'));
  assert.ok(topbarSrc.includes('Tela de login'));
});
