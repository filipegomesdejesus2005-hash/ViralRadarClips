import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import type { SocialProvider } from './types';

const APP_COOKIE_NAME = 'radar_app_sid';
const KICK_COOKIE_NAME = 'radar_kick_sid';
const IG_UID_COOKIE_NAME = 'vr_ig_uid';
const BROWSER_UID_COOKIE_NAME = 'vr_browser_uid';
const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes

export interface AuthenticatedUser {
  userId: string;
  provider: string;
  username?: string;
}

export interface OAuthStatePayload {
  state: string;
  provider: SocialProvider;
  userId: string;
  codeVerifier?: string;
  returnTo: string;
  iat: number;
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.KICK_CLIENT_SECRET ||
    process.env.TWITCH_CLIENT_SECRET ||
    'viral-radar-local-dev-secret'
  );
}

export function signSessionToken(value: string): string {
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(value).digest('base64url');
  return `${value}.${sig}`;
}

export function verifySessionToken(raw: string | undefined | null): string | null {
  if (!raw || !raw.includes('.')) return null;
  const idx = raw.lastIndexOf('.');
  const value = raw.slice(0, idx);
  const sig = raw.slice(idx + 1);
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(value).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return value;
}

const signValue = signSessionToken;
const verifySignedValue = verifySessionToken;

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 120);
}

/**
 * Resolves the authenticated user strictly from HMAC-verified HttpOnly session cookies
 * created by server.js (`radar_app_sid` or `radar_kick_sid`).
 * Returns null if the request has no valid signed session.
 */
export function getAuthenticatedUser(req: NextRequest): AuthenticatedUser | null {
  const kickCookie = req.cookies.get(KICK_COOKIE_NAME)?.value;
  const verifiedKickSid = kickCookie ? verifySignedValue(kickCookie) : null;

  const appCookie = req.cookies.get(APP_COOKIE_NAME)?.value;
  if (appCookie) {
    const verified = verifySignedValue(appCookie);
    if (verified) {
      try {
        const parsed = JSON.parse(Buffer.from(verified, 'base64url').toString('utf8')) as {
          provider?: string;
          username?: string;
          userId?: string | number;
        };
        const prov = parsed.provider || 'app';
        if (parsed.userId) {
          return {
            userId: safeId(`${prov}:${parsed.userId}`),
            provider: prov,
            username: parsed.username
          };
        }
        // Proteção retroativa para sessões antigas sem userId explícito: usa o SID criptográfico único ou hash completo do payload
        if (verifiedKickSid) {
          return {
            userId: safeId(`${prov}:${verifiedKickSid.slice(0, 32)}`),
            provider: prov,
            username: parsed.username
          };
        }
        if (parsed.username && prov !== 'quick') {
          return {
            userId: safeId(`${prov}:${parsed.username}`),
            provider: prov,
            username: parsed.username
          };
        }
        const payloadHash = crypto.createHash('sha256').update(verified).digest('hex').slice(0, 24);
        return {
          userId: safeId(`${prov}:${payloadHash}`),
          provider: prov,
          username: parsed.username
        };
      } catch {
        // fall through to kick cookie
      }
    }
  }

  if (verifiedKickSid) {
    return {
      userId: safeId(`kick:${verifiedKickSid.slice(0, 32)}`),
      provider: 'kick'
    };
  }

  const igUidCookie = req.cookies.get(IG_UID_COOKIE_NAME)?.value;
  if (igUidCookie) {
    const verifiedIg = verifySignedValue(igUidCookie);
    if (verifiedIg) {
      try {
        const parsed = JSON.parse(Buffer.from(verifiedIg, 'base64url').toString('utf8')) as {
          igUserId?: string;
          username?: string;
        };
        if (parsed.igUserId) {
          return {
            userId: safeId(`instagram:${parsed.igUserId}`),
            provider: 'instagram',
            username: parsed.username
          };
        }
      } catch {
        // ignore invalid cookie
      }
    }
  }

  const browserUidCookie = req.cookies.get(BROWSER_UID_COOKIE_NAME)?.value;
  if (browserUidCookie) {
    const verifiedBrowserUid = verifySignedValue(browserUidCookie);
    if (verifiedBrowserUid) {
      return {
        userId: safeId(`web:${verifiedBrowserUid}`),
        provider: 'web'
      };
    }
  }

  return null;
}

function shouldUseSecureCookie(req?: NextRequest): boolean {
  if (process.env.VERCEL === '1') return true;
  if (req) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if (proto === 'https') return true;
    if (req.nextUrl?.protocol === 'https:') return true;
    return false;
  }
  return process.env.NODE_ENV === 'production';
}

export function createBrowserSessionUser(
  res: NextResponse,
  req?: NextRequest
): AuthenticatedUser {
  const rawId = crypto.randomBytes(16).toString('hex');
  res.cookies.set({
    name: BROWSER_UID_COOKIE_NAME,
    value: signValue(rawId),
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    path: '/',
    maxAge: 90 * 24 * 60 * 60
  });
  return {
    userId: safeId(`web:${rawId}`),
    provider: 'web'
  };
}

export function restoreBrowserSessionCookieIfWebUser(
  res: NextResponse,
  userId: string,
  req?: NextRequest
): void {
  if (!userId.startsWith('web:')) return;
  const rawId = userId.slice('web:'.length);
  if (!rawId) return;
  res.cookies.set({
    name: BROWSER_UID_COOKIE_NAME,
    value: signValue(rawId),
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    path: '/',
    maxAge: 90 * 24 * 60 * 60
  });
}

export function getAppBaseUrl(req?: NextRequest): string {
  const configured =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const proto = req.headers.get('x-forwarded-proto') || 'http';
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function getOAuthStateCookieName(provider: SocialProvider): string {
  return `vr_oauth_state_${provider}`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function setOAuthStateCookie(
  res: NextResponse,
  payload: OAuthStatePayload,
  req?: NextRequest
): void {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signed = signValue(encoded);
  res.cookies.set({
    name: getOAuthStateCookieName(payload.provider),
    value: signed,
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    path: '/',
    maxAge: OAUTH_STATE_TTL_SECONDS
  });
}

export function readAndVerifyOAuthStateCookie(
  req: NextRequest,
  provider: SocialProvider
): OAuthStatePayload | null {
  const raw = req.cookies.get(getOAuthStateCookieName(provider))?.value;
  const verified = verifySignedValue(raw);
  if (!verified) return null;
  try {
    const payload = JSON.parse(Buffer.from(verified, 'base64url').toString('utf8')) as OAuthStatePayload;
    if (payload.provider !== provider) return null;
    if (Date.now() - payload.iat > OAUTH_STATE_TTL_SECONDS * 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

export function clearOAuthStateCookie(
  res: NextResponse,
  provider: SocialProvider,
  req?: NextRequest
): void {
  res.cookies.set({
    name: getOAuthStateCookieName(provider),
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    path: '/',
    maxAge: 0
  });
}
