import fs from 'fs';
import { Readable } from 'stream';
import { ensureVerticalShortMedia } from '../mediaPipeline';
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

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const YOUTUBE_CHANNELS_URL = 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true';
const YOUTUBE_UPLOAD_INIT_URL =
  'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly'
];

const YOUTUBE_SHORTS_MAX_SEC = 180; // Shorts aceita até 3 minutos

function getClientId(): string {
  return process.env.YOUTUBE_CLIENT_ID?.trim() || '';
}

function getClientSecret(): string {
  return process.env.YOUTUBE_CLIENT_SECRET?.trim() || '';
}

export const youtubeAdapter: SocialProviderAdapter = {
  provider: 'youtube',
  label: 'YouTube Shorts',
  usesPkce: false,

  isConfigured() {
    const missingEnvVars: string[] = [];
    if (!getClientId()) missingEnvVars.push('YOUTUBE_CLIENT_ID');
    if (!getClientSecret()) missingEnvVars.push('YOUTUBE_CLIENT_SECRET');
    return { configured: missingEnvVars.length === 0, missingEnvVars };
  },

  getRedirectUri(baseUrl: string): string {
    return (
      process.env.YOUTUBE_REDIRECT_URI?.trim() ||
      `${baseUrl.replace(/\/+$/, '')}/api/integrations/youtube/callback`
    );
  },

  getAuthUrl({ state, redirectUri }) {
    const url = new URL(GOOGLE_AUTH_URL);
    url.searchParams.set('client_id', getClientId());
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', YOUTUBE_SCOPES.join(' '));
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('include_granted_scopes', 'true');
    url.searchParams.set('state', state);
    return url.toString();
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenBundle> {
    const body = new URLSearchParams({
      code,
      client_id: getClientId(),
      client_secret: getClientSecret(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!res.ok || !data.access_token) {
      throw new ProviderHttpError(
        'youtube',
        res.status,
        data.error_description || data.error || 'Falha ao trocar código OAuth do YouTube.'
      );
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
      scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : YOUTUBE_SCOPES
    };
  },

  async refreshAccessToken(account: SocialAccountRecord): Promise<OAuthTokenBundle> {
    if (!account.refreshToken) {
      throw new ProviderHttpError(
        'youtube',
        401,
        'Conta YouTube sem refresh_token. Reconecte a conta para autorizar acesso offline.'
      );
    }
    const body = new URLSearchParams({
      client_id: getClientId(),
      client_secret: getClientSecret(),
      refresh_token: account.refreshToken,
      grant_type: 'refresh_token'
    });

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      scope?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new ProviderHttpError(
        'youtube',
        res.status,
        data.error_description || 'Falha ao renovar token do YouTube.'
      );
    }
    return {
      accessToken: data.access_token,
      refreshToken: account.refreshToken,
      expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
      scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : account.scopes
    };
  },

  async fetchProfile(accessToken: string): Promise<ProviderProfile> {
    const res = await fetch(YOUTUBE_CHANNELS_URL, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const json = (await res.json().catch(() => ({}))) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
        };
      }>;
      error?: { message?: string };
    };

    const channel = json.items?.[0];
    if (!res.ok || !channel) {
      throw new ProviderHttpError(
        'youtube',
        res.status,
        json.error?.message || 'Nenhum canal do YouTube encontrado nesta conta Google.'
      );
    }

    const handle = channel.snippet?.customUrl || channel.snippet?.title || channel.id;
    return {
      providerAccountId: channel.id,
      handle: handle.startsWith('@') ? handle : `@${handle.replace(/\s+/g, '')}`,
      displayName: channel.snippet?.title || handle,
      avatarUrl:
        channel.snippet?.thumbnails?.medium?.url ||
        channel.snippet?.thumbnails?.default?.url ||
        null,
      meta: { channelId: channel.id }
    };
  },

  async revokeToken(account: SocialAccountRecord): Promise<void> {
    const token = account.refreshToken || account.accessToken;
    if (!token) return;
    await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`, {
      method: 'POST'
    }).catch(() => {});
  },

  validateClip({ media, metadata }): ClipValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const yt = metadata.youtube;

    if (!yt?.title?.trim()) {
      errors.push('YouTube Shorts exige um título.');
    } else if (yt.title.trim().length > 100) {
      errors.push('Título do YouTube Shorts deve ter no máximo 100 caracteres.');
    }
    if (yt?.description && yt.description.length > 5000) {
      errors.push('Descrição do YouTube deve ter no máximo 5.000 caracteres.');
    }
    if (media.durationSeconds != null && media.durationSeconds > YOUTUBE_SHORTS_MAX_SEC) {
      warnings.push(
        'Vídeos acima de 3 minutos serão publicados como vídeo comum no YouTube (não como Short).'
      );
    }
    if (media.width && media.height && media.width > media.height) {
      warnings.push(
        'Clipe 16:9 detectado: será convertido automaticamente para vertical 9:16 para subir como YouTube Short.'
      );
    }
    return { valid: errors.length === 0, errors, warnings };
  },

  async publishVideo({ accessToken, media, metadata }): Promise<PublishOutcome> {
    // Garante formato vertical 9:16 real (720x1280, SAR 1:1, DAR 9:16) e duração <= 59.5s (quando clipe ~60s) / <= 179s
    const verticalMedia = await ensureVerticalShortMedia(media, {
      maxDurationSeconds: 179,
      trimNearSixtySeconds: true
    });

    const yt = metadata.youtube;
    const baseTitle = (yt?.title || 'Clipe Viral').trim();
    const title = /#shorts\b/i.test(baseTitle)
      ? baseTitle.slice(0, 100)
      : `${baseTitle.slice(0, 91).trim()} #Shorts`;

    const rawDesc = (yt?.description || '').trim();
    const description = /#shorts\b/i.test(rawDesc)
      ? rawDesc
      : `${rawDesc}${rawDesc ? '\n\n' : ''}#Shorts`;

    const tags = Array.from(
      new Set([
        ...(yt?.tags || []).map((t) => t.replace(/^#/, '').trim()).filter(Boolean),
        'Shorts',
        'YouTubeShorts'
      ])
    );

    const videoResource = {
      snippet: {
        title,
        description: description.slice(0, 5000),
        tags,
        categoryId: '20' // Gaming
      },
      status: {
        privacyStatus: yt?.privacy || 'public',
        selfDeclaredMadeForKids: Boolean(yt?.madeForKids)
      }
    };

    const initRes = await fetch(YOUTUBE_UPLOAD_INIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(verticalMedia.sizeBytes),
        'X-Upload-Content-Type': 'video/mp4'
      },
      body: JSON.stringify(videoResource)
    });

    const uploadUrl = initRes.headers.get('location');
    if (!initRes.ok || !uploadUrl) {
      const errJson = (await initRes.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new ProviderHttpError(
        'youtube',
        initRes.status,
        errJson.error?.message || 'Falha ao iniciar upload resumable no YouTube.'
      );
    }

    const fileStream = fs.createReadStream(verticalMedia.filePath);
    const webStream = Readable.toWeb(fileStream) as unknown as BodyInit;

    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(verticalMedia.sizeBytes)
      },
      body: webStream,
      // @ts-expect-error Node fetch requires duplex='half' when streaming request body
      duplex: 'half'
    });

    const uploaded = (await uploadRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };

    if (!uploadRes.ok || !uploaded.id) {
      throw new ProviderHttpError(
        'youtube',
        uploadRes.status,
        uploaded.error?.message || 'Falha ao enviar vídeo para o YouTube.'
      );
    }

    return {
      externalPostId: uploaded.id,
      externalUrl: `https://youtube.com/shorts/${uploaded.id}`,
      rawStatus: 'PUBLISHED'
    };
  }
};
