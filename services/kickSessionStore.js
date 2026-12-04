const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_STORE_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'viral-radar-data', 'kick-store.json')
  : path.join(__dirname, '..', '.data', 'kick-store.json');
const COOKIE_NAME = 'radar_kick_sid';
const PKCE_COOKIE_NAME = 'radar_kick_pkce';
const SESS_COOKIE_NAME = 'radar_kick_sess';
const FOLLOWS_COOKIE_NAME = 'radar_kick_follows';
const PKCE_TTL_MS = 10 * 60 * 1000;

function shouldUseSecureCookies(req) {
  if (process.env.VERCEL === '1') return true;
  const proto = req?.headers?.['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

function appendCookieHeader(res, cookieStr) {
  if (typeof res.append === 'function') {
    res.append('Set-Cookie', cookieStr);
    return;
  }
  const prev = res.getHeader?.('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

class KickSessionStore {
  /**
   * @param {{ storePath?: string, secret?: string }} [options]
   */
  constructor(options = {}) {
    this.storePath = options.storePath || DEFAULT_STORE_PATH;
    this.secret = options.secret
      || process.env.SESSION_SECRET
      || process.env.KICK_CLIENT_SECRET
      || process.env.TWITCH_CLIENT_SECRET
      || crypto.randomBytes(32).toString('hex');

    this.pkceStates = new Map();
    this.sessions = new Map();
    this.revokedSids = new Set();
    this.followsByOwner = new Map();
    this.webTokensByOwner = new Map();
    this.lastOwnerBySid = new Map();

    this.loadFromDisk();
  }

  encryptValue(plain) {
    const key = crypto.createHash('sha256').update(String(this.secret)).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
  }

  decryptValue(stored) {
    if (!stored || typeof stored !== 'string') return '';
    if (!stored.startsWith('enc:v1:')) return stored;
    const parts = stored.slice('enc:v1:'.length).split('.');
    if (parts.length !== 3) return '';
    try {
      const key = crypto.createHash('sha256').update(String(this.secret)).digest();
      const iv = Buffer.from(parts[0], 'base64url');
      const tag = Buffer.from(parts[1], 'base64url');
      const data = Buffer.from(parts[2], 'base64url');
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      return '';
    }
  }

  loadFromDisk() {
    try {
      if (!fs.existsSync(this.storePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const [sid, sess] of Object.entries(raw.sessions || {})) {
          this.sessions.set(sid, sess);
        }
        for (const [owner, list] of Object.entries(raw.followsByOwner || {})) {
          if (Array.isArray(list)) {
            this.followsByOwner.set(owner, list);
          }
        }
        for (const [owner, encToken] of Object.entries(raw.webTokensByOwner || {})) {
          if (typeof encToken === 'string' && encToken) {
            this.webTokensByOwner.set(owner, encToken);
          }
        }
        for (const [sid, owner] of Object.entries(raw.lastOwnerBySid || {})) {
          if (typeof owner === 'string' && owner) {
            this.lastOwnerBySid.set(sid, owner);
          }
        }
      }
    } catch (err) {
      console.warn('Não foi possível carregar estado da Kick do disco:', err.message);
    }
  }

  saveToDisk() {
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      const payload = {
        sessions: Object.fromEntries(this.sessions.entries()),
        followsByOwner: Object.fromEntries(this.followsByOwner.entries()),
        webTokensByOwner: Object.fromEntries(this.webTokensByOwner.entries()),
        lastOwnerBySid: Object.fromEntries(this.lastOwnerBySid.entries())
      };
      const tmpPath = `${this.storePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.storePath);
    } catch (err) {
      console.warn('Não foi possível salvar estado da Kick em disco:', err.message);
    }
  }

  signSid(sid) {
    const sig = crypto.createHmac('sha256', this.secret).update(sid).digest('base64url');
    return `${sid}.${sig}`;
  }

  verifySignedSid(token) {
    if (!token || typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const sid = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = crypto.createHmac('sha256', this.secret).update(sid).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    return sid;
  }

  getSidFromRequest(req) {
    const cookies = parseCookies(req.headers?.cookie);
    const raw = cookies[COOKIE_NAME];
    return this.verifySignedSid(raw);
  }

  ensureSid(req, res) {
    let sid = this.getSidFromRequest(req);
    if (!sid) {
      sid = crypto.randomBytes(24).toString('base64url');
      this.setSidCookie(res, sid, req);
    }
    return sid;
  }

  setSidCookie(res, sid, req = null) {
    const signed = this.signSid(sid);
    const cookieParts = [
      `${COOKIE_NAME}=${encodeURIComponent(signed)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${30 * 24 * 60 * 60}`
    ];
    if (shouldUseSecureCookies(req)) {
      cookieParts.push('Secure');
    }
    appendCookieHeader(res, cookieParts.join('; '));
  }

  clearSidCookie(res) {
    appendCookieHeader(res, `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }

  setPkceCookie(res, entry, req = null) {
    const encrypted = this.encryptValue(JSON.stringify(entry));
    const parts = [
      `${PKCE_COOKIE_NAME}=${encodeURIComponent(encrypted)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      'Max-Age=600'
    ];
    if (shouldUseSecureCookies(req)) parts.push('Secure');
    appendCookieHeader(res, parts.join('; '));
  }

  clearPkceCookie(res) {
    appendCookieHeader(res, `${PKCE_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }

  consumePkceFromRequest(req, res, expectedState) {
    const fromMem = this.consumePkceState(expectedState);
    this.clearPkceCookie(res);
    if (fromMem) return fromMem;

    const cookies = parseCookies(req?.headers?.cookie);
    const raw = cookies[PKCE_COOKIE_NAME];
    if (!raw) return null;
    try {
      const parsed = JSON.parse(this.decryptValue(raw));
      if (!parsed || parsed.state !== expectedState) return null;
      if (Date.now() - Number(parsed.createdAt || 0) > PKCE_TTL_MS) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  setSessionCookie(res, sessionData, req = null) {
    if (!sessionData) return;
    const encrypted = this.encryptValue(JSON.stringify(sessionData));
    if (encrypted.length > 3800) return;
    const parts = [
      `${SESS_COOKIE_NAME}=${encodeURIComponent(encrypted)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${30 * 24 * 60 * 60}`
    ];
    if (shouldUseSecureCookies(req)) parts.push('Secure');
    appendCookieHeader(res, parts.join('; '));
  }

  clearSessionCookie(res) {
    appendCookieHeader(res, `${SESS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }

  setFollowsCookie(res, channels, req = null) {
    if (!Array.isArray(channels)) return;
    const compact = channels.slice(0, 80).map((c) => c.slug).filter(Boolean);
    const signed = this.signSid(Buffer.from(JSON.stringify(compact), 'utf8').toString('base64url'));
    if (signed.length > 3800) return;
    const parts = [
      `${FOLLOWS_COOKIE_NAME}=${encodeURIComponent(signed)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${90 * 24 * 60 * 60}`
    ];
    if (shouldUseSecureCookies(req)) parts.push('Secure');
    appendCookieHeader(res, parts.join('; '));
  }

  hydrateFromRequest(req) {
    const sid = this.getSidFromRequest(req);
    if (!sid) return;
    const cookies = parseCookies(req?.headers?.cookie);

    if (!this.sessions.has(sid) && !this.revokedSids.has(sid) && cookies[SESS_COOKIE_NAME]) {
      try {
        const sess = JSON.parse(this.decryptValue(cookies[SESS_COOKIE_NAME]));
        if (sess && sess.accessToken) {
          this.sessions.set(sid, sess);
          if (sess.user?.user_id) {
            this.lastOwnerBySid.set(sid, `kick:${sess.user.user_id}`);
          }
        }
      } catch {
        // ignore invalid cookie
      }
    }

    const ownerKey = this.getOwnerKey(sid);
    const existingFollows = this.followsByOwner.get(ownerKey);
    if ((!existingFollows || existingFollows.length === 0) && cookies[FOLLOWS_COOKIE_NAME]) {
      const verified = this.verifySignedSid(cookies[FOLLOWS_COOKIE_NAME]);
      if (verified) {
        try {
          const slugs = JSON.parse(Buffer.from(verified, 'base64url').toString('utf8'));
          if (Array.isArray(slugs) && slugs.length > 0) {
            this.followsByOwner.set(
              ownerKey,
              slugs.map((s) => ({
                slug: String(s).toLowerCase(),
                name: String(s),
                profile_picture: '',
                broadcaster_user_id: null,
                added_at: new Date().toISOString()
              }))
            );
          }
        } catch {
          // ignore
        }
      }
    }
  }

  savePkceState(state, data) {
    const now = Date.now();
    for (const [k, v] of this.pkceStates.entries()) {
      if (now - v.createdAt > PKCE_TTL_MS) {
        this.pkceStates.delete(k);
      }
    }
    this.pkceStates.set(state, { ...data, createdAt: now });
  }

  consumePkceState(state) {
    const entry = this.pkceStates.get(state);
    if (!entry) return null;
    this.pkceStates.delete(state);
    if (Date.now() - entry.createdAt > PKCE_TTL_MS) {
      return null;
    }
    return entry;
  }

  getSession(sid) {
    if (!sid) return null;
    return this.sessions.get(sid) || null;
  }

  setSession(sid, sessionData) {
    this.revokedSids.delete(sid);
    this.sessions.set(sid, sessionData);
    if (sessionData?.user?.user_id) {
      this.lastOwnerBySid.set(sid, `kick:${sessionData.user.user_id}`);
    }
    this.saveToDisk();
  }

  deleteSession(sid) {
    if (!sid) return;
    this.revokedSids.add(sid);
    this.sessions.delete(sid);
    this.saveToDisk();
  }

  getOwnerKey(sid) {
    const session = this.getSession(sid);
    if (session?.user?.user_id) {
      return `kick:${session.user.user_id}`;
    }
    if (sid && this.lastOwnerBySid.has(sid)) {
      return this.lastOwnerBySid.get(sid);
    }
    return sid ? `anon:${sid}` : 'anon:default';
  }

  setWebSessionToken(ownerKey, rawToken) {
    if (!ownerKey || !rawToken) return;
    this.webTokensByOwner.set(ownerKey, this.encryptValue(rawToken));
    this.saveToDisk();
  }

  getWebSessionToken(ownerKey) {
    if (!ownerKey) return '';
    const raw = this.webTokensByOwner.get(ownerKey);
    return raw ? this.decryptValue(raw) : '';
  }

  deleteWebSessionToken(ownerKey) {
    if (!ownerKey) return false;
    const existed = this.webTokensByOwner.delete(ownerKey);
    if (existed) this.saveToDisk();
    return existed;
  }

  mergeAnonFollowsIntoUser(sid, userId) {
    if (!sid || !userId) return;
    const anonKey = `anon:${sid}`;
    const userKey = `kick:${userId}`;
    const anonList = this.followsByOwner.get(anonKey);
    if (!anonList || anonList.length === 0) return;

    const userList = this.followsByOwner.get(userKey) || [];
    const seen = new Set(userList.map((c) => c.slug));
    for (const ch of anonList) {
      if (!seen.has(ch.slug)) {
        userList.push(ch);
        seen.add(ch.slug);
      }
    }
    this.followsByOwner.set(userKey, userList);
    this.followsByOwner.delete(anonKey);
    this.saveToDisk();
  }

  listFollowedChannels(ownerKey) {
    return [...(this.followsByOwner.get(ownerKey) || [])];
  }

  addFollowedChannel(ownerKey, channel) {
    const slug = String(channel.slug || '').trim().toLowerCase();
    if (!slug) throw new Error('Slug do canal inválido.');

    const current = this.followsByOwner.get(ownerKey) || [];
    const existingIdx = current.findIndex((c) => c.slug === slug);
    const normalized = {
      slug,
      name: channel.name || slug,
      profile_picture: channel.profile_picture || '',
      broadcaster_user_id: channel.broadcaster_user_id || null,
      added_at: existingIdx >= 0 ? current[existingIdx].added_at : new Date().toISOString()
    };

    if (existingIdx >= 0) {
      current[existingIdx] = normalized;
    } else {
      current.push(normalized);
    }

    this.followsByOwner.set(ownerKey, current);
    this.saveToDisk();
    return [...current];
  }

  addFollowedChannelsBulk(ownerKey, channels) {
    if (!Array.isArray(channels) || channels.length === 0) {
      return this.listFollowedChannels(ownerKey);
    }
    const current = [...(this.followsByOwner.get(ownerKey) || [])];
    const indexBySlug = new Map(current.map((c, idx) => [c.slug, idx]));
    const nowIso = new Date().toISOString();
    let addedCount = 0;

    for (const ch of channels) {
      const slug = String(ch?.slug || ch?.channel_slug || '')
        .trim()
        .toLowerCase()
        .replace(/^@/, '');
      if (!slug || !/^[a-z0-9_-]{1,64}$/.test(slug)) continue;

      const existingIdx = indexBySlug.get(slug);
      const existing = existingIdx !== undefined ? current[existingIdx] : null;
      const normalized = {
        slug,
        name: ch.name || ch.user_username || ch.username || existing?.name || slug,
        profile_picture:
          ch.profile_picture || ch.avatar || existing?.profile_picture || '',
        broadcaster_user_id:
          ch.broadcaster_user_id || ch.user_id || existing?.broadcaster_user_id || null,
        added_at: existing?.added_at || nowIso
      };

      if (existingIdx !== undefined) {
        current[existingIdx] = normalized;
      } else {
        indexBySlug.set(slug, current.length);
        current.push(normalized);
        addedCount += 1;
      }
    }

    this.followsByOwner.set(ownerKey, current);
    this.saveToDisk();
    return { channels: [...current], addedCount };
  }

  removeFollowedChannel(ownerKey, slug) {
    const normalizedSlug = String(slug || '').trim().toLowerCase();
    const current = this.followsByOwner.get(ownerKey) || [];
    const next = current.filter((c) => c.slug !== normalizedSlug);
    this.followsByOwner.set(ownerKey, next);
    this.saveToDisk();
    return [...next];
  }
}

module.exports = {
  KickSessionStore,
  COOKIE_NAME
};
