import crypto from 'crypto';
import fs from 'fs';
import type { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, signSessionToken, verifySessionToken } from './session';
import { getSocialIntegrationsStore } from './store';

export const META_GRAPH_VERSION = 'v21.0';
export const META_DIALOG_OAUTH_URL = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;
export const META_GRAPH_BASE_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
export const META_RUPLOAD_BASE_URL = `https://rupload.facebook.com/ig-api-upload/${META_GRAPH_VERSION}`;

export const IG_SESSION_COOKIE = 'vr_ig_session';
export const IG_UID_COOKIE = 'vr_ig_uid';
export const IG_OAUTH_STATE_COOKIE = 'vr_ig_oauth_state';

const FALLBACK_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement',
  'business_management'
];

export interface InstagramSessionData {
  accessToken: string;
  expiresAt: number | null;
  igUserId: string;
  igUsername: string;
  displayName: string;
  avatarUrl: string | null;
  pageId?: string | null;
  pageName?: string | null;
  connectedAt: string;
}

export class InstagramApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'InstagramApiError';
    this.status = status;
  }
}

export function getMetaAppId(): string {
  return process.env.META_APP_ID?.trim() || process.env.INSTAGRAM_APP_ID?.trim() || '';
}

export function getMetaAppSecret(): string {
  return process.env.META_APP_SECRET?.trim() || process.env.INSTAGRAM_APP_SECRET?.trim() || '';
}

export function getMetaConfigId(): string {
  return process.env.META_CONFIG_ID?.trim() || '';
}

export function getPublicBaseUrl(req?: NextRequest): string {
  const configured =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.PUBLIC_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (req) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';
    const host =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      req.headers.get('host') ||
      'localhost:3000';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function getInstagramCallbackUri(req?: NextRequest): string {
  if (process.env.INSTAGRAM_REDIRECT_URI?.trim()) {
    return process.env.INSTAGRAM_REDIRECT_URI.trim();
  }
  return `${getPublicBaseUrl(req)}/api/auth/instagram/callback`;
}

export function checkInstagramEnvConfig(): { configured: boolean; missingEnvVars: string[] } {
  const missingEnvVars: string[] = [];
  if (!getMetaAppId()) missingEnvVars.push('META_APP_ID');
  if (!getMetaAppSecret()) missingEnvVars.push('META_APP_SECRET');
  if (!getMetaConfigId()) missingEnvVars.push('META_CONFIG_ID');
  return {
    configured: missingEnvVars.length === 0,
    missingEnvVars
  };
}

function getEncryptionKey(): Buffer {
  const raw =
    process.env.INTEGRATIONS_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.META_APP_SECRET ||
    process.env.KICK_CLIENT_SECRET ||
    process.env.TWITCH_CLIENT_SECRET ||
    'viral-radar-local-encryption-key';
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptPayload(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptPayload(stored: string | undefined | null): string | null {
  if (!stored || !stored.startsWith('enc:v1:')) return null;
  const parts = stored.slice('enc:v1:'.length).split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function isProductionSecure(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

export function setInstagramOAuthStateCookie(
  res: NextResponse,
  payload: { state: string; userId?: string | null; returnTo: string }
): void {
  const encoded = Buffer.from(
    JSON.stringify({ ...payload, iat: Date.now() }),
    'utf8'
  ).toString('base64url');
  res.cookies.set({
    name: IG_OAUTH_STATE_COOKIE,
    value: signSessionToken(encoded),
    httpOnly: true,
    secure: isProductionSecure(),
    sameSite: 'lax',
    path: '/',
    maxAge: 10 * 60
  });
}

export function readInstagramOAuthStateCookie(
  req: NextRequest
): { state: string; userId?: string | null; returnTo: string; iat: number } | null {
  const raw = req.cookies.get(IG_OAUTH_STATE_COOKIE)?.value;
  const verified = verifySessionToken(raw);
  if (!verified) return null;
  try {
    const parsed = JSON.parse(Buffer.from(verified, 'base64url').toString('utf8')) as {
      state: string;
      userId?: string | null;
      returnTo: string;
      iat: number;
    };
    if (Date.now() - parsed.iat > 10 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearInstagramOAuthStateCookie(res: NextResponse): void {
  res.cookies.set({
    name: IG_OAUTH_STATE_COOKIE,
    value: '',
    httpOnly: true,
    secure: isProductionSecure(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  });
}

export function setInstagramSessionCookie(res: NextResponse, session: InstagramSessionData): void {
  const secure = isProductionSecure();
  const maxAge = 60 * 24 * 60 * 60; // 60 days

  const encrypted = encryptPayload(JSON.stringify(session));
  res.cookies.set({
    name: IG_SESSION_COOKIE,
    value: encrypted,
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge
  });

  const uidToken = signSessionToken(
    Buffer.from(
      JSON.stringify({ igUserId: session.igUserId, username: session.igUsername }),
      'utf8'
    ).toString('base64url')
  );
  res.cookies.set({
    name: IG_UID_COOKIE,
    value: uidToken,
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge
  });
}

export function clearInstagramSessionCookies(res: NextResponse): void {
  const secure = isProductionSecure();
  for (const name of [IG_SESSION_COOKIE, IG_UID_COOKIE, IG_OAUTH_STATE_COOKIE]) {
    res.cookies.set({
      name,
      value: '',
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 0
    });
  }
}

export function readInstagramSessionCookie(req: NextRequest): InstagramSessionData | null {
  const raw = req.cookies.get(IG_SESSION_COOKIE)?.value;
  const plain = decryptPayload(raw);
  if (!plain) return null;
  try {
    const parsed = JSON.parse(plain) as InstagramSessionData;
    if (!parsed.accessToken || !parsed.igUserId) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolve a sessão ativa do Instagram tanto do cookie HttpOnly criptografado (`vr_ig_session`)
 * quanto do store unificado/PostgreSQL (`social_accounts`).
 */
export async function resolveInstagramSession(
  req: NextRequest
): Promise<InstagramSessionData | null> {
  const cookieSess = readInstagramSessionCookie(req);
  const user = getAuthenticatedUser(req);

  if (user) {
    const store = getSocialIntegrationsStore();
    await store.hydrateUser(req, user.userId);
    const stored = store.getAccount(user.userId, 'instagram');
    if (stored && stored.accessToken) {
      const igUserId = stored.meta?.igUserId || stored.providerAccountId;
      const cleanUsername = stored.handle.replace(/^@/, '');
      return {
        accessToken: stored.accessToken,
        expiresAt: stored.expiresAt,
        igUserId,
        igUsername: cleanUsername,
        displayName: stored.displayName || `@${cleanUsername}`,
        avatarUrl: stored.avatarUrl,
        pageId: (stored.meta?.facebookPageId as string | undefined) || null,
        pageName: (stored.meta?.facebookPageName as string | undefined) || null,
        connectedAt: stored.createdAt
      };
    }

    // Se havia cookie vr_ig_session recém-autenticado e o usuário tem sessão principal, sincroniza com o Postgres
    if (cookieSess) {
      const cleanHandle = `@${cookieSess.igUsername.replace(/^@/, '')}`;
      await store.upsertAccountPersisted({
        userId: user.userId,
        provider: 'instagram',
        providerAccountId: cookieSess.igUserId,
        handle: cleanHandle,
        displayName: cookieSess.displayName || cleanHandle,
        avatarUrl: cookieSess.avatarUrl,
        accessToken: cookieSess.accessToken,
        refreshToken: cookieSess.accessToken,
        expiresAt: cookieSess.expiresAt,
        scopes: FALLBACK_SCOPES,
        meta: {
          igUserId: cookieSess.igUserId,
          facebookPageId: cookieSess.pageId || undefined,
          facebookPageName: cookieSess.pageName || undefined
        }
      });
      return cookieSess;
    }
  }

  return cookieSess;
}

export function buildMetaUnifiedOAuthUrl(params: {
  redirectUri: string;
  state: string;
}): string {
  const appId = getMetaAppId();
  const configId = getMetaConfigId();
  const url = new URL(META_DIALOG_OAUTH_URL);

  url.searchParams.set('client_id', appId);
  if (configId) {
    url.searchParams.set('config_id', configId);
  } else {
    url.searchParams.set('scope', FALLBACK_SCOPES.join(','));
  }
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', params.state);

  return url.toString();
}

export async function exchangeMetaOAuthCode(params: {
  code: string;
  redirectUri: string;
}): Promise<{ accessToken: string; expiresAt: number }> {
  const appId = getMetaAppId();
  const appSecret = getMetaAppSecret();

  const tokenUrl = new URL(`${META_GRAPH_BASE_URL}/oauth/access_token`);
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('client_secret', appSecret);
  tokenUrl.searchParams.set('redirect_uri', params.redirectUri);
  tokenUrl.searchParams.set('code', params.code);

  const shortRes = await fetch(tokenUrl.toString());
  const shortJson = (await shortRes.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };

  if (!shortRes.ok || !shortJson.access_token) {
    throw new InstagramApiError(
      shortRes.status || 400,
      shortJson.error?.message || 'Falha ao trocar o código OAuth da Meta por access_token.'
    );
  }

  // Tenta converter para token de longa duração (~60 dias); se o config_id já retornar System/Business token longo, mantém fallback seguro
  try {
    const longUrl = new URL(`${META_GRAPH_BASE_URL}/oauth/access_token`);
    longUrl.searchParams.set('grant_type', 'fb_exchange_token');
    longUrl.searchParams.set('client_id', appId);
    longUrl.searchParams.set('client_secret', appSecret);
    longUrl.searchParams.set('fb_exchange_token', shortJson.access_token);

    const longRes = await fetch(longUrl.toString());
    const longJson = (await longRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
    };
    if (longRes.ok && longJson.access_token) {
      const ttl = longJson.expires_in || 60 * 24 * 60 * 60;
      return {
        accessToken: longJson.access_token,
        expiresAt: Date.now() + ttl * 1000
      };
    }
  } catch {
    // fallback para o token já obtido
  }

  const fallbackTtl = shortJson.expires_in || 60 * 24 * 60 * 60;
  return {
    accessToken: shortJson.access_token,
    expiresAt: Date.now() + fallbackTtl * 1000
  };
}

interface GraphIgNode {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
}

interface GraphPageNode {
  id: string;
  name?: string;
  instagram_business_account?: GraphIgNode;
  connected_instagram_account?: GraphIgNode;
}

export async function fetchLinkedInstagramAccount(accessToken: string): Promise<{
  igUserId: string;
  igUsername: string;
  displayName: string;
  avatarUrl: string | null;
  pageId: string | null;
  pageName: string | null;
}> {
  // 1. Busca direta em /me/accounts (Páginas do Facebook vinculadas à conta Instagram Business/Creator)
  const pagesUrl = new URL(`${META_GRAPH_BASE_URL}/me/accounts`);
  pagesUrl.searchParams.set(
    'fields',
    'id,name,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}'
  );
  pagesUrl.searchParams.set('limit', '100');
  pagesUrl.searchParams.set('access_token', accessToken);

  const pagesRes = await fetch(pagesUrl.toString());
  const pagesJson = (await pagesRes.json().catch(() => ({}))) as {
    data?: GraphPageNode[];
    error?: { message?: string };
  };

  if (!pagesRes.ok) {
    throw new InstagramApiError(
      pagesRes.status || 400,
      pagesJson.error?.message || 'Falha ao consultar contas vinculadas na Meta Graph API.'
    );
  }

  const pickFromPages = (pages: GraphPageNode[] | undefined) => {
    for (const page of pages || []) {
      const ig = page.instagram_business_account || page.connected_instagram_account;
      if (ig?.id) {
        const cleanUser = (ig.username || ig.name || ig.id).replace(/^@/, '');
        return {
          igUserId: ig.id,
          igUsername: cleanUser,
          displayName: ig.name || `@${cleanUser}`,
          avatarUrl: ig.profile_picture_url || null,
          pageId: page.id,
          pageName: page.name || null
        };
      }
    }
    return null;
  };

  const directMatch = pickFromPages(pagesJson.data);
  if (directMatch) return directMatch;

  // 2. Fallback para portfólios empresariais (Facebook Login for Business /me/businesses)
  try {
    const bizUrl = new URL(`${META_GRAPH_BASE_URL}/me/businesses`);
    bizUrl.searchParams.set(
      'fields',
      'id,name,owned_pages{id,name,instagram_business_account{id,username,name,profile_picture_url}},client_pages{id,name,instagram_business_account{id,username,name,profile_picture_url}}'
    );
    bizUrl.searchParams.set('access_token', accessToken);
    const bizRes = await fetch(bizUrl.toString());
    if (bizRes.ok) {
      const bizJson = (await bizRes.json().catch(() => ({}))) as {
        data?: Array<{
          owned_pages?: { data?: GraphPageNode[] };
          client_pages?: { data?: GraphPageNode[] };
        }>;
      };
      for (const biz of bizJson.data || []) {
        const match =
          pickFromPages(biz.owned_pages?.data) || pickFromPages(biz.client_pages?.data);
        if (match) return match;
      }
    }
  } catch {
    // continua para fallback debug_token
  }

  // 3. Fallback granular_scopes via debug_token (comum no Unified Login / Facebook Login for Business)
  const appId = getMetaAppId();
  const appSecret = getMetaAppSecret();
  if (appId && appSecret) {
    try {
      const dbgUrl = new URL(`${META_GRAPH_BASE_URL}/debug_token`);
      dbgUrl.searchParams.set('input_token', accessToken);
      dbgUrl.searchParams.set('access_token', `${appId}|${appSecret}`);
      const dbgRes = await fetch(dbgUrl.toString());
      if (dbgRes.ok) {
        const dbgJson = (await dbgRes.json().catch(() => ({}))) as {
          data?: {
            granular_scopes?: Array<{ scope?: string; target_ids?: string[] }>;
          };
        };
        const scopes = dbgJson.data?.granular_scopes || [];
        const igScope = scopes.find(
          (s) =>
            (s.scope === 'instagram_basic' || s.scope === 'instagram_content_publish') &&
            Array.isArray(s.target_ids) &&
            s.target_ids.length > 0
        );
        const targetIgId = igScope?.target_ids?.[0];
        if (targetIgId) {
          const igUrl = new URL(`${META_GRAPH_BASE_URL}/${encodeURIComponent(targetIgId)}`);
          igUrl.searchParams.set('fields', 'id,username,name,profile_picture_url');
          igUrl.searchParams.set('access_token', accessToken);
          const igRes = await fetch(igUrl.toString());
          if (igRes.ok) {
            const igNode = (await igRes.json().catch(() => ({}))) as GraphIgNode;
            if (igNode.id) {
              const cleanUser = (igNode.username || igNode.name || igNode.id).replace(/^@/, '');
              return {
                igUserId: igNode.id,
                igUsername: cleanUser,
                displayName: igNode.name || `@${cleanUser}`,
                avatarUrl: igNode.profile_picture_url || null,
                pageId: null,
                pageName: null
              };
            }
          }
        }
      }
    } catch {
      // ignora erro de fallback
    }
  }

  throw new InstagramApiError(
    400,
    'Nenhuma conta Instagram Profissional (Business ou Creator) vinculada a uma Página do Facebook foi encontrada nesta autorização.'
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface PublishReelParams {
  accessToken: string;
  igUserId: string;
  caption: string;
  shareToFeed?: boolean;
  /** Caminho local em disco para envio via Resumable Upload (`rupload.facebook.com`) */
  localFilePath?: string;
  /** Buffer MP4 em memória para envio via Resumable Upload (`rupload.facebook.com`) */
  videoBuffer?: Buffer;
  /** URL HTTPS pública do MP4 (ex.: Vercel Blob) para envio via `video_url` */
  publicVideoUrl?: string;
}

export interface PublishReelResult {
  mediaId: string;
  creationId: string;
  permalink: string | null;
  uploadStrategy: 'resumable' | 'video_url';
}

/**
 * Fluxo oficial completo da Meta Graph API v21.0 para publicação de Instagram Reels:
 * 1. Criação do container (`media_type=REELS`) via `video_url` (URL pública HTTPS)
 *    OU Resumable Upload (`upload_type=resumable` -> `rupload.facebook.com`) para arquivos/Blobs.
 * 2. Polling de `status_code` até `FINISHED` (tratando `ERROR`, `EXPIRED` e timeout).
 * 3. Publicação final em `/{ig_user_id}/media_publish`.
 */
export async function publishInstagramReel(
  params: PublishReelParams
): Promise<PublishReelResult> {
  const { accessToken, igUserId } = params;
  if (!accessToken || !igUserId) {
    throw new InstagramApiError(
      401,
      'Sessão do Instagram ausente ou inválida. Conecte sua conta novamente.'
    );
  }

  const trimmedCaption = (params.caption || '').trim().slice(0, 2200);
  const shareToFeed = params.shareToFeed === false ? false : true;

  const hasPublicHttpsUrl =
    Boolean(params.publicVideoUrl) &&
    params.publicVideoUrl!.startsWith('https://') &&
    !params.publicVideoUrl!.includes('localhost') &&
    !params.publicVideoUrl!.includes('127.0.0.1');

  let creationId = '';
  let uploadStrategy: 'resumable' | 'video_url' = 'video_url';

  if (hasPublicHttpsUrl && !params.videoBuffer) {
    // Estratégia A: URL HTTPS pública (ex.: Vercel Blob CDN)
    uploadStrategy = 'video_url';
    const createBody = new URLSearchParams({
      media_type: 'REELS',
      video_url: params.publicVideoUrl!,
      caption: trimmedCaption,
      share_to_feed: shareToFeed ? 'true' : 'false',
      access_token: accessToken
    });

    const createRes = await fetch(
      `${META_GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: createBody.toString()
      }
    );
    const createJson = (await createRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };

    if (!createRes.ok || !createJson.id) {
      throw new InstagramApiError(
        createRes.status || 400,
        createJson.error?.message || 'A Meta recusou a criação do container de Reels (video_url).'
      );
    }
    creationId = createJson.id;
  } else {
    // Estratégia B: Resumable Upload oficial (`upload_type=resumable` + `rupload.facebook.com`)
    uploadStrategy = 'resumable';
    const mp4Bytes =
      params.videoBuffer ||
      (params.localFilePath && fs.existsSync(/* turbopackIgnore: true */ params.localFilePath)
        ? fs.readFileSync(/* turbopackIgnore: true */ params.localFilePath)
        : null);

    if (!mp4Bytes || mp4Bytes.byteLength === 0) {
      throw new InstagramApiError(
        400,
        'Arquivo de vídeo MP4 não encontrado para upload resumível no Instagram Reels.'
      );
    }

    const initRes = await fetch(
      `${META_GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          media_type: 'REELS',
          upload_type: 'resumable',
          caption: trimmedCaption,
          share_to_feed: shareToFeed
        })
      }
    );
    const initJson = (await initRes.json().catch(() => ({}))) as {
      id?: string;
      uri?: string;
      error?: { message?: string };
    };

    if (!initRes.ok || !initJson.id) {
      throw new InstagramApiError(
        initRes.status || 400,
        initJson.error?.message ||
          'Falha ao iniciar sessão de Resumable Upload na Graph API do Instagram.'
      );
    }

    creationId = initJson.id;
    const ruploadUrl = initJson.uri || `${META_RUPLOAD_BASE_URL}/${encodeURIComponent(creationId)}`;

    const uploadRes = await fetch(ruploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${accessToken}`,
        offset: '0',
        file_size: String(mp4Bytes.byteLength),
        'Content-Type': 'application/octet-stream'
      },
      body: new Uint8Array(mp4Bytes)
    });
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      success?: boolean;
      debug_info?: { message?: string };
      error?: { message?: string };
    };

    if (!uploadRes.ok || uploadJson.error) {
      throw new InstagramApiError(
        uploadRes.status || 400,
        uploadJson.error?.message ||
          uploadJson.debug_info?.message ||
          'Falha ao enviar bytes do vídeo para rupload.facebook.com.'
      );
    }
  }

  // Polling do container até status_code === FINISHED
  const maxAttempts = 36; // ~108s (3s por tentativa)
  let containerReady = false;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(3000);

    const checkUrl = new URL(`${META_GRAPH_BASE_URL}/${encodeURIComponent(creationId)}`);
    checkUrl.searchParams.set('fields', 'status_code,status');
    checkUrl.searchParams.set('access_token', accessToken);

    const checkRes = await fetch(checkUrl.toString());
    const checkJson = (await checkRes.json().catch(() => ({}))) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };

    if (!checkRes.ok && checkJson.error?.message) {
      throw new InstagramApiError(checkRes.status || 400, checkJson.error.message);
    }

    const code = checkJson.status_code;
    if (code === 'FINISHED' || code === 'PUBLISHED') {
      containerReady = true;
      break;
    }

    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new InstagramApiError(
        400,
        checkJson.status || `O Instagram reportou erro ao processar o Reel (status: ${code}).`
      );
    }
  }

  if (!containerReady) {
    throw new InstagramApiError(
      504,
      'Tempo limite excedido aguardando o processamento do Reel pelos servidores da Meta.'
    );
  }

  // Publica o container finalizado
  const publishBody = new URLSearchParams({
    creation_id: creationId,
    access_token: accessToken
  });

  const pubRes = await fetch(
    `${META_GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: publishBody.toString()
    }
  );
  const pubJson = (await pubRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };

  if (!pubRes.ok || !pubJson.id) {
    throw new InstagramApiError(
      pubRes.status || 400,
      pubJson.error?.message || 'Falha ao finalizar publicação em /{ig_user_id}/media_publish.'
    );
  }

  // Busca opcional do permalink público do Reel publicado
  let permalink: string | null = null;
  try {
    const linkUrl = new URL(`${META_GRAPH_BASE_URL}/${encodeURIComponent(pubJson.id)}`);
    linkUrl.searchParams.set('fields', 'permalink');
    linkUrl.searchParams.set('access_token', accessToken);
    const linkRes = await fetch(linkUrl.toString());
    if (linkRes.ok) {
      const linkJson = (await linkRes.json().catch(() => ({}))) as { permalink?: string };
      permalink = linkJson.permalink || null;
    }
  } catch {
    // permalink opcional
  }

  return {
    mediaId: pubJson.id,
    creationId,
    permalink,
    uploadStrategy
  };
}
