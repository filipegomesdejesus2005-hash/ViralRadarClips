import type {
  ClipValidationResult,
  OAuthTokenBundle,
  ProviderProfile,
  PublishMetadataByProvider,
  PublishOutcome,
  SocialAccountRecord,
  SocialProviderAdapter
} from '../types';
import { ProviderHttpError } from './tiktok';

const GRAPH_VERSION = 'v21.0';
const META_AUTH_URL = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;
const GRAPH_BASE_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

const INSTAGRAM_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement'
];

const REELS_MAX_DURATION_SEC = 90;

function getAppId(): string {
  return process.env.INSTAGRAM_APP_ID?.trim() || '';
}

function getAppSecret(): string {
  return process.env.INSTAGRAM_APP_SECRET?.trim() || '';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildInstagramCaption(ig?: PublishMetadataByProvider['instagram']): string {
  const base = (ig?.caption || '').trim();
  const tags = (ig?.hashtags || [])
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`));
  if (!tags.length) return base;
  return base ? `${base}\n\n${tags.join(' ')}` : tags.join(' ');
}

export const instagramAdapter: SocialProviderAdapter = {
  provider: 'instagram',
  label: 'Instagram Reels',
  usesPkce: false,

  isConfigured() {
    const missingEnvVars: string[] = [];
    if (!getAppId()) missingEnvVars.push('INSTAGRAM_APP_ID');
    if (!getAppSecret()) missingEnvVars.push('INSTAGRAM_APP_SECRET');
    return { configured: missingEnvVars.length === 0, missingEnvVars };
  },

  getRedirectUri(baseUrl: string): string {
    return (
      process.env.INSTAGRAM_REDIRECT_URI?.trim() ||
      `${baseUrl.replace(/\/+$/, '')}/api/integrations/instagram/callback`
    );
  },

  getAuthUrl({ state, redirectUri }) {
    const url = new URL(META_AUTH_URL);
    url.searchParams.set('client_id', getAppId());
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', INSTAGRAM_SCOPES.join(','));
    url.searchParams.set('state', state);
    return url.toString();
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenBundle> {
    const shortUrl = new URL(`${GRAPH_BASE_URL}/oauth/access_token`);
    shortUrl.searchParams.set('client_id', getAppId());
    shortUrl.searchParams.set('client_secret', getAppSecret());
    shortUrl.searchParams.set('redirect_uri', redirectUri);
    shortUrl.searchParams.set('code', code);

    const shortRes = await fetch(shortUrl.toString());
    const shortData = (await shortRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!shortRes.ok || !shortData.access_token) {
      throw new ProviderHttpError(
        'instagram',
        shortRes.status,
        shortData.error?.message || 'Falha ao trocar código OAuth do Instagram/Meta.'
      );
    }

    // Troca o token de curta duração por um long-lived token (~60 dias)
    const longUrl = new URL(`${GRAPH_BASE_URL}/oauth/access_token`);
    longUrl.searchParams.set('grant_type', 'fb_exchange_token');
    longUrl.searchParams.set('client_id', getAppId());
    longUrl.searchParams.set('client_secret', getAppSecret());
    longUrl.searchParams.set('fb_exchange_token', shortData.access_token);

    const longRes = await fetch(longUrl.toString());
    const longData = (await longRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
    };

    const finalToken = longRes.ok && longData.access_token ? longData.access_token : shortData.access_token;
    const finalExpires = longData.expires_in || shortData.expires_in || 60 * 24 * 60 * 60;

    return {
      accessToken: finalToken,
      refreshToken: finalToken, // Meta renova long-lived token usando o próprio token vigente
      expiresAt: Date.now() + finalExpires * 1000,
      scopes: INSTAGRAM_SCOPES
    };
  },

  async refreshAccessToken(account: SocialAccountRecord): Promise<OAuthTokenBundle> {
    const token = account.refreshToken || account.accessToken;
    if (!token) {
      throw new ProviderHttpError('instagram', 401, 'Token do Instagram ausente. Reconecte a conta.');
    }
    const url = new URL(`${GRAPH_BASE_URL}/oauth/access_token`);
    url.searchParams.set('grant_type', 'fb_exchange_token');
    url.searchParams.set('client_id', getAppId());
    url.searchParams.set('client_secret', getAppSecret());
    url.searchParams.set('fb_exchange_token', token);

    const res = await fetch(url.toString());
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!res.ok || !data.access_token) {
      throw new ProviderHttpError(
        'instagram',
        res.status,
        data.error?.message || 'Falha ao renovar token do Instagram.'
      );
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in || 60 * 24 * 60 * 60) * 1000,
      scopes: account.scopes
    };
  },

  async fetchProfile(accessToken: string): Promise<ProviderProfile> {
    const url = new URL(`${GRAPH_BASE_URL}/me/accounts`);
    url.searchParams.set(
      'fields',
      'id,name,instagram_business_account{id,username,name,profile_picture_url}'
    );
    url.searchParams.set('access_token', accessToken);

    const res = await fetch(url.toString());
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        name: string;
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new ProviderHttpError(
        'instagram',
        res.status,
        json.error?.message || 'Não foi possível consultar páginas vinculadas ao Instagram.'
      );
    }

    const linkedPage = (json.data || []).find((page) => Boolean(page.instagram_business_account?.id));
    const ig = linkedPage?.instagram_business_account;
    if (!linkedPage || !ig) {
      throw new ProviderHttpError(
        'instagram',
        400,
        'Nenhuma conta Instagram Business/Creator vinculada a uma Página do Facebook foi encontrada.'
      );
    }

    const handle = ig.username ? `@${ig.username.replace(/^@/, '')}` : ig.name || ig.id;
    return {
      providerAccountId: ig.id,
      handle,
      displayName: ig.name || handle,
      avatarUrl: ig.profile_picture_url || null,
      meta: {
        igUserId: ig.id,
        facebookPageId: linkedPage.id,
        facebookPageName: linkedPage.name
      }
    };
  },

  validateClip({ media, metadata }): ClipValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const ig = metadata.instagram;

    if (!media.mimeType.includes('mp4') && !media.mimeType.includes('quicktime')) {
      errors.push('Instagram Reels exige vídeo em formato MP4 ou MOV (H.264 + AAC).');
    }
    if (!media.publicUrl.startsWith('https://')) {
      warnings.push(
        'Instagram Graph API exige uma URL HTTPS pública (configure PUBLIC_BASE_URL com HTTPS em produção ou túnel local).'
      );
    }
    if (media.durationSeconds != null) {
      if (media.durationSeconds < 3) {
        errors.push('Instagram Reels exige vídeos com pelo menos 3 segundos.');
      }
      if (media.durationSeconds > REELS_MAX_DURATION_SEC) {
        errors.push('Instagram Reels via Graph API aceita vídeos de até 90 segundos.');
      }
    }
    if (media.width && media.height && media.width > media.height) {
      warnings.push('Instagram Reels recomenda proporção vertical 9:16 (1080x1920).');
    }
    const caption = buildInstagramCaption(ig);
    if (caption.length > 2200) {
      errors.push('Legenda + hashtags do Instagram ultrapassam 2.200 caracteres.');
    }
    return { valid: errors.length === 0, errors, warnings };
  },

  async publishVideo({ account, accessToken, media, metadata }): Promise<PublishOutcome> {
    const igUserId = account.meta?.igUserId || account.providerAccountId;
    if (!igUserId) {
      throw new ProviderHttpError('instagram', 400, 'ID da conta Instagram Business ausente.');
    }
    if (!media.publicUrl.startsWith('https://')) {
      throw new ProviderHttpError(
        'instagram',
        400,
        'Instagram Reels exige PUBLIC_BASE_URL com HTTPS público acessível pelos servidores da Meta.'
      );
    }

    const igMeta = metadata.instagram;
    const caption = buildInstagramCaption(igMeta).slice(0, 2200);

    // 1. Cria container de mídia REELS
    const createBody = new URLSearchParams({
      media_type: 'REELS',
      video_url: media.publicUrl,
      caption,
      share_to_feed: igMeta?.shareToFeed === false ? 'false' : 'true',
      access_token: accessToken
    });

    const createRes = await fetch(`${GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: createBody.toString()
    });
    const createJson = (await createRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !createJson.id) {
      throw new ProviderHttpError(
        'instagram',
        createRes.status,
        createJson.error?.message || 'Instagram recusou a criação do container de Reels.'
      );
    }

    const creationId = createJson.id;

    // 2. Polling até status_code === FINISHED
    let ready = false;
    for (let attempt = 0; attempt < 24; attempt++) {
      await sleep(3000);
      const checkUrl = new URL(`${GRAPH_BASE_URL}/${encodeURIComponent(creationId)}`);
      checkUrl.searchParams.set('fields', 'status_code,status');
      checkUrl.searchParams.set('access_token', accessToken);

      const checkRes = await fetch(checkUrl.toString());
      const checkJson = (await checkRes.json().catch(() => ({}))) as {
        status_code?: string;
        status?: string;
        error?: { message?: string };
      };
      if (checkJson.status_code === 'FINISHED') {
        ready = true;
        break;
      }
      if (checkJson.status_code === 'ERROR' || checkJson.status_code === 'EXPIRED') {
        throw new ProviderHttpError(
          'instagram',
          400,
          checkJson.status || 'Instagram falhou ao processar o vídeo do Reel.'
        );
      }
    }

    if (!ready) {
      throw new ProviderHttpError(
        'instagram',
        504,
        'Tempo limite excedido aguardando o Instagram processar o Reel.'
      );
    }

    // 3. Publica o container
    const pubBody = new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken
    });
    const pubRes = await fetch(`${GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: pubBody.toString()
    });
    const pubJson = (await pubRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!pubRes.ok || !pubJson.id) {
      throw new ProviderHttpError(
        'instagram',
        pubRes.status,
        pubJson.error?.message || 'Falha ao publicar o Reel no Instagram.'
      );
    }

    // Busca permalink se disponível
    let permalink: string | null = null;
    try {
      const linkUrl = new URL(`${GRAPH_BASE_URL}/${encodeURIComponent(pubJson.id)}`);
      linkUrl.searchParams.set('fields', 'permalink');
      linkUrl.searchParams.set('access_token', accessToken);
      const linkRes = await fetch(linkUrl.toString());
      if (linkRes.ok) {
        const linkJson = (await linkRes.json().catch(() => ({}))) as { permalink?: string };
        permalink = linkJson.permalink || null;
      }
    } catch {
      // permalink é opcional
    }

    return {
      externalPostId: pubJson.id,
      externalUrl: permalink,
      rawStatus: 'PUBLISHED'
    };
  }
};
