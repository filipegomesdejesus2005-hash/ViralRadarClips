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
import {
  buildMetaUnifiedOAuthUrl,
  checkInstagramEnvConfig,
  exchangeMetaOAuthCode,
  fetchLinkedInstagramAccount,
  getMetaAppId,
  getMetaAppSecret,
  META_GRAPH_BASE_URL,
  publishInstagramReel
} from '../instagramUnified';
import { ProviderHttpError } from './tiktok';

const INSTAGRAM_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement',
  'business_management'
];

const REELS_MAX_DURATION_SEC = 90;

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
    return checkInstagramEnvConfig();
  },

  getRedirectUri(baseUrl: string): string {
    return (
      process.env.INSTAGRAM_REDIRECT_URI?.trim() ||
      `${baseUrl.replace(/\/+$/, '')}/api/auth/instagram/callback`
    );
  },

  getAuthUrl({ state, redirectUri }) {
    return buildMetaUnifiedOAuthUrl({ state, redirectUri });
  },

  async exchangeCode({ code, redirectUri }): Promise<OAuthTokenBundle> {
    try {
      const token = await exchangeMetaOAuthCode({ code, redirectUri });
      return {
        accessToken: token.accessToken,
        refreshToken: token.accessToken,
        expiresAt: token.expiresAt,
        scopes: INSTAGRAM_SCOPES
      };
    } catch (err) {
      throw new ProviderHttpError(
        'instagram',
        400,
        err instanceof Error ? err.message : 'Falha ao trocar código OAuth do Instagram/Meta.'
      );
    }
  },

  async refreshAccessToken(account: SocialAccountRecord): Promise<OAuthTokenBundle> {
    const token = account.refreshToken || account.accessToken;
    if (!token) {
      throw new ProviderHttpError(
        'instagram',
        401,
        'Token do Instagram ausente. Reconecte a conta.'
      );
    }
    const url = new URL(`${META_GRAPH_BASE_URL}/oauth/access_token`);
    url.searchParams.set('grant_type', 'fb_exchange_token');
    url.searchParams.set('client_id', getMetaAppId());
    url.searchParams.set('client_secret', getMetaAppSecret());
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
    const linked = await fetchLinkedInstagramAccount(accessToken);
    const handle = `@${linked.igUsername.replace(/^@/, '')}`;
    return {
      providerAccountId: linked.igUserId,
      handle,
      displayName: linked.displayName || handle,
      avatarUrl: linked.avatarUrl,
      meta: {
        igUserId: linked.igUserId,
        facebookPageId: linked.pageId || undefined,
        facebookPageName: linked.pageName || undefined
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

    const verticalMedia = await ensureVerticalShortMedia(media, {
      maxDurationSeconds: 89.5,
      syncPublicBlob: true
    });

    const igMeta = metadata.instagram;
    const caption = buildInstagramCaption(igMeta).slice(0, 2200);

    const hasHttpsUrl =
      verticalMedia.publicUrl.startsWith('https://') &&
      !verticalMedia.publicUrl.includes('localhost') &&
      !verticalMedia.publicUrl.includes('127.0.0.1');

    const result = await publishInstagramReel({
      accessToken,
      igUserId,
      caption,
      shareToFeed: igMeta?.shareToFeed === false ? false : true,
      publicVideoUrl: hasHttpsUrl ? verticalMedia.publicUrl : undefined,
      localFilePath: verticalMedia.filePath
    });

    return {
      externalPostId: result.mediaId,
      externalUrl: result.permalink,
      rawStatus: 'PUBLISHED'
    };
  }
};
