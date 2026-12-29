import fs from 'fs';
import { ensureVerticalShortMedia } from '../mediaPipeline';
import {
  computeTikTokChunkPlan,
  TIKTOK_MULTI_CHUNK_SIZE,
  TIKTOK_SINGLE_CHUNK_MAX_BYTES,
  type TikTokChunkPlan,
  type TikTokChunkRange
} from './tiktokChunkPlan';
import type {
  ClipValidationResult,
  OAuthTokenBundle,
  ProviderProfile,
  PublishMetadataByProvider,
  PublishOutcome,
  SocialAccountRecord,
  SocialProviderAdapter,
  StagedMediaRecord,
  TikTokCreatorInfo,
  TikTokPrivacyLevel
} from '../types';

const TIKTOK_AUTH_URL = 'https://www.tiktok.com/v2/auth/authorize/';
const TIKTOK_TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const TIKTOK_REVOKE_URL = 'https://open.tiktokapis.com/v2/oauth/revoke/';
// Apenas campos cobertos por user.info.basic (o campo "username" exige user.info.profile e causava 401 scope_not_authorized; obtemos @username via creator_info/query com video.publish)
const TIKTOK_USER_INFO_URL =
  'https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name';
const TIKTOK_CREATOR_INFO_URL = 'https://open.tiktokapis.com/v2/post/publish/creator_info/query/';
const TIKTOK_PUBLISH_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/video/init/';
const TIKTOK_PUBLISH_STATUS_URL = 'https://open.tiktokapis.com/v2/post/publish/status/fetch/';

const TIKTOK_SCOPES = ['user.info.basic', 'video.publish'];
export const TIKTOK_ANALYTICS_SCOPES = ['user.info.stats', 'video.list'] as const;
const TIKTOK_MAX_DURATION_SEC = 600; // 10 min

function buildRequestedTikTokScopes(extraScopes?: string[]): string[] {
  const scopeSet = new Set<string>(TIKTOK_SCOPES);
  const basicOnlyRequested =
    Array.isArray(extraScopes) && extraScopes.includes('__basic_only__');
  const displayDisabled =
    process.env.TIKTOK_ENABLE_DISPLAY_SCOPES?.trim().toLowerCase() === 'false';

  if (!basicOnlyRequested && !displayDisabled) {
    for (const s of TIKTOK_ANALYTICS_SCOPES) scopeSet.add(s);
  }
  const envExtra = process.env.TIKTOK_EXTRA_SCOPES?.trim();
  if (envExtra && !basicOnlyRequested) {
    for (const s of envExtra.split(/[,\s]+/).filter(Boolean)) {
      scopeSet.add(s);
    }
  }
  if (Array.isArray(extraScopes)) {
    for (const s of extraScopes) {
      if (s && typeof s === 'string' && s !== '__basic_only__') {
        scopeSet.add(s.trim());
      }
    }
  }
  return Array.from(scopeSet);
}

export {
  computeTikTokChunkPlan,
  TIKTOK_MULTI_CHUNK_SIZE,
  TIKTOK_SINGLE_CHUNK_MAX_BYTES,
  type TikTokChunkPlan,
  type TikTokChunkRange
};

export class ProviderHttpError extends Error {
  readonly status: number;
  readonly provider: string;
  constructor(provider: string, status: number, message: string) {
    super(message);
    this.name = 'ProviderHttpError';
    this.provider = provider;
    this.status = status;
  }
}

function getClientKey(): string {
  return process.env.TIKTOK_CLIENT_KEY?.trim() || '';
}

function getClientSecret(): string {
  return process.env.TIKTOK_CLIENT_SECRET?.trim() || '';
}

export async function queryTikTokCreatorInfo(accessToken: string): Promise<TikTokCreatorInfo> {
  const res = await fetch(TIKTOK_CREATOR_INFO_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8'
    }
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: {
      creator_avatar_url?: string;
      creator_username?: string;
      creator_nickname?: string;
      privacy_level_options?: TikTokPrivacyLevel[];
      comment_disabled?: boolean;
      duet_disabled?: boolean;
      stitch_disabled?: boolean;
      max_video_post_duration_sec?: number;
    };
    error?: { code?: string; message?: string };
  };

  if (!res.ok || (json.error?.code && json.error.code !== 'ok')) {
    throw new ProviderHttpError(
      'tiktok',
      res.status || 400,
      json.error?.message || 'Não foi possível consultar creator_info do TikTok.'
    );
  }

  const d = json.data || {};
  const validOptions: TikTokPrivacyLevel[] =
    Array.isArray(d.privacy_level_options) && d.privacy_level_options.length > 0
      ? d.privacy_level_options
      : ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

  return {
    creatorAvatarUrl: d.creator_avatar_url || null,
    creatorUsername: d.creator_username || '',
    creatorNickname: d.creator_nickname || d.creator_username || 'TikTok Creator',
    privacyLevelOptions: validOptions,
    commentDisabled: Boolean(d.comment_disabled),
    duetDisabled: Boolean(d.duet_disabled),
    stitchDisabled: Boolean(d.stitch_disabled),
    maxVideoPostDurationSec: d.max_video_post_duration_sec || TIKTOK_MAX_DURATION_SEC,
    isSandboxApp: false
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const tiktokAdapter: SocialProviderAdapter = {
  provider: 'tiktok',
  label: 'TikTok',
  // Login Kit for Web usa client_secret no backend (PKCE no TikTok v2 é voltado a Desktop/Mobile e pode rejeitar code_verifier no gateway Web)
  usesPkce: false,

  isConfigured() {
    const missingEnvVars: string[] = [];
    if (!getClientKey()) missingEnvVars.push('TIKTOK_CLIENT_KEY');
    if (!getClientSecret()) missingEnvVars.push('TIKTOK_CLIENT_SECRET');
    return { configured: missingEnvVars.length === 0, missingEnvVars };
  },

  getRedirectUri(baseUrl: string): string {
    const configured = process.env.TIKTOK_REDIRECT_URI?.trim();
    if (configured) {
      return configured.replace(
        /\/api\/integrations\/tiktok\/callback\/?$/i,
        '/api/auth/tiktok/callback'
      );
    }
    return `${baseUrl.replace(/\/+$/, '')}/api/auth/tiktok/callback`;
  },

  getAuthUrl({ state, codeChallenge, redirectUri, extraScopes }) {
    const requestedScopes = buildRequestedTikTokScopes(extraScopes);
    const url = new URL(TIKTOK_AUTH_URL);
    url.searchParams.set('client_key', getClientKey());
    url.searchParams.set('scope', requestedScopes.join(','));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    if (this.usesPkce && codeChallenge) {
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
    }
    return url.toString();
  },

  async exchangeCode({ code, codeVerifier, redirectUri }): Promise<OAuthTokenBundle> {
    let normalizedCode = code;
    try {
      if (normalizedCode.includes('%')) {
        normalizedCode = decodeURIComponent(normalizedCode);
      }
    } catch {
      // keep raw code
    }

    const body = new URLSearchParams({
      client_key: getClientKey(),
      client_secret: getClientSecret(),
      code: normalizedCode,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri
    });
    if (this.usesPkce && codeVerifier) {
      body.set('code_verifier', codeVerifier);
    }

    const res = await fetch(TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache'
      },
      body: body.toString()
    });
    const raw = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      open_id?: string;
      error?: string | { code?: string; message?: string };
      error_description?: string;
      message?: string;
      data?: {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
        open_id?: string;
        description?: string;
      };
    };

    const accessToken = raw.access_token || raw.data?.access_token;
    const refreshToken = raw.refresh_token || raw.data?.refresh_token || null;
    const expiresIn = raw.expires_in ?? raw.data?.expires_in;
    const rawScope = raw.scope || raw.data?.scope;
    const openId = raw.open_id || raw.data?.open_id;

    if (!res.ok || !accessToken) {
      const errDetail =
        raw.error_description ||
        (typeof raw.error === 'object' ? raw.error?.message || raw.error?.code : raw.error) ||
        raw.data?.description ||
        raw.message ||
        'Falha ao trocar código OAuth do TikTok.';
      throw new ProviderHttpError('tiktok', res.status || 400, errDetail);
    }

    return {
      accessToken,
      refreshToken,
      expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : null,
      scopes: rawScope ? rawScope.split(/[,\s]+/).filter(Boolean) : TIKTOK_SCOPES,
      providerAccountId: openId,
      meta: openId ? { openId } : undefined
    };
  },

  async refreshAccessToken(account: SocialAccountRecord): Promise<OAuthTokenBundle> {
    if (!account.refreshToken) {
      throw new ProviderHttpError('tiktok', 401, 'Conta TikTok sem refresh_token. Reconecte a conta.');
    }
    const body = new URLSearchParams({
      client_key: getClientKey(),
      client_secret: getClientSecret(),
      grant_type: 'refresh_token',
      refresh_token: account.refreshToken
    });
    const res = await fetch(TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      open_id?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new ProviderHttpError(
        'tiktok',
        res.status,
        data.error_description || 'Falha ao renovar token do TikTok.'
      );
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || account.refreshToken,
      expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
      scopes: data.scope ? data.scope.split(/[,\s]+/).filter(Boolean) : account.scopes,
      providerAccountId: data.open_id || account.providerAccountId
    };
  },

  async fetchProfile(accessToken: string, tokenBundle?: OAuthTokenBundle): Promise<ProviderProfile> {
    const [basicResult, creatorInfo] = await Promise.all([
      fetch(TIKTOK_USER_INFO_URL, {
        headers: { Authorization: `Bearer ${accessToken}` }
      })
        .then(async (r) => {
          const j = (await r.json().catch(() => ({}))) as {
            data?: {
              user?: {
                open_id?: string;
                display_name?: string;
                username?: string;
                avatar_url?: string;
              };
            };
            error?: { code?: string; message?: string };
          };
          return { ok: r.ok, status: r.status, json: j };
        })
        .catch(() => null),
      queryTikTokCreatorInfo(accessToken).catch(() => null)
    ]);

    const user = basicResult?.json?.data?.user;
    const openId =
      user?.open_id ||
      tokenBundle?.providerAccountId ||
      (creatorInfo?.creatorUsername ? `tk_${creatorInfo.creatorUsername}` : 'tiktok_user');

    const rawUsername = creatorInfo?.creatorUsername || user?.username || '';
    const displayName =
      user?.display_name ||
      creatorInfo?.creatorNickname ||
      (rawUsername ? `@${rawUsername.replace(/^@/, '')}` : 'Conta TikTok');
    const handle = rawUsername
      ? `@${rawUsername.replace(/^@/, '')}`
      : user?.display_name || displayName;
    const avatarUrl = user?.avatar_url || creatorInfo?.creatorAvatarUrl || null;

    return {
      providerAccountId: openId,
      handle,
      displayName,
      avatarUrl,
      meta: { openId }
    };
  },

  async revokeToken(account: SocialAccountRecord): Promise<void> {
    if (!account.accessToken) return;
    const body = new URLSearchParams({
      client_key: getClientKey(),
      client_secret: getClientSecret(),
      token: account.accessToken
    });
    await fetch(TIKTOK_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }).catch(() => {});
  },

  validateClip({ media, metadata }): ClipValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const tk = metadata.tiktok;

    if (!media.mimeType.includes('mp4') && !media.mimeType.includes('quicktime') && !media.mimeType.includes('webm')) {
      errors.push('TikTok aceita vídeos em MP4, MOV ou WebM.');
    }
    if (media.durationSeconds != null) {
      if (media.durationSeconds < 3) {
        errors.push('TikTok exige vídeos com pelo menos 3 segundos.');
      }
      if (media.durationSeconds > TIKTOK_MAX_DURATION_SEC) {
        errors.push('TikTok aceita vídeos de até 10 minutos.');
      }
    }
    if (media.width && media.height && media.width > media.height) {
      warnings.push('TikTok performa melhor em formato vertical 9:16 (ex.: 1080x1920).');
    }
    const fullCaption = buildTikTokCaption(tk);
    if (fullCaption.length > 2200) {
      errors.push('Legenda + hashtags do TikTok ultrapassam 2.200 caracteres.');
    }
    return { valid: errors.length === 0, errors, warnings };
  },

  async publishVideo({ accessToken, media, metadata }): Promise<PublishOutcome> {
    const verticalMedia = await ensureVerticalShortMedia(media, {
      maxDurationSeconds: 599
    });
    const tk = metadata.tiktok;
    const caption = buildTikTokCaption(tk);

    const diskStat = await fs.promises.stat(verticalMedia.filePath);
    const chunkPlan = computeTikTokChunkPlan(diskStat.size);
    const { videoSize: totalSize, chunkSize, totalChunkCount, chunks } = chunkPlan;

    const requestedPrivacy = tk?.privacy || 'PUBLIC_TO_EVERYONE';

    const requestPublishInit = async (privacyLevel: string) => {
      const r = await fetch(TIKTOK_PUBLISH_INIT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify({
          post_info: {
            title: caption.slice(0, 2200),
            privacy_level: privacyLevel,
            disable_comment: Boolean(tk?.disableComment),
            disable_duet: Boolean(tk?.disableDuet),
            disable_stitch: Boolean(tk?.disableStitch),
            brand_content_toggle: Boolean(tk?.brandContentToggle),
            brand_organic_toggle: Boolean(tk?.brandOrganicToggle)
          },
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalSize,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount
          }
        })
      });
      const j = (await r.json().catch(() => ({}))) as {
        data?: { publish_id?: string; upload_url?: string };
        error?: { code?: string; message?: string };
      };
      return { res: r, json: j };
    };

    const { res: initRes, json: initJson } = await requestPublishInit(requestedPrivacy);

    if (!initRes.ok || !initJson.data?.upload_url || !initJson.data?.publish_id) {
      const apiErrorMessage =
        initJson.error?.code === 'unaudited_client_can_only_post_to_private_accounts'
          ? 'A API do TikTok recusou postagem pública porque o app ainda não foi aprovado em auditoria (unaudited_client_can_only_post_to_private_accounts). Selecione Privado para testar ou conclua o App Review de Produção no TikTok for Developers.'
          : initJson.error?.message || 'TikTok recusou a inicialização do upload.';
      throw new ProviderHttpError('tiktok', initRes.status, apiErrorMessage);
    }

    const { upload_url: uploadUrl, publish_id: publishId } = initJson.data;

    // Upload sequencial dos chunks exatos (o último chunk absorve quaisquer bytes restantes até o fim do arquivo)
    const handle = await fs.promises.open(verticalMedia.filePath, 'r');
    try {
      for (const chunk of chunks) {
        const buf = Buffer.allocUnsafe(chunk.size);
        let filled = 0;
        while (filled < chunk.size) {
          const { bytesRead } = await handle.read(
            buf,
            filled,
            chunk.size - filled,
            chunk.start + filled
          );
          if (bytesRead <= 0) break;
          filled += bytesRead;
        }

        if (filled !== chunk.size) {
          throw new ProviderHttpError(
            'tiktok',
            500,
            `Leitura incompleta do arquivo de vídeo no chunk ${chunk.index + 1}/${totalChunkCount} (${filled}/${chunk.size} bytes).`
          );
        }

        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': verticalMedia.mimeType || media.mimeType || 'video/mp4',
            'Content-Length': String(chunk.size),
            'Content-Range': chunk.contentRange
          },
          body: new Uint8Array(buf.buffer, buf.byteOffset, chunk.size)
        });

        if (!putRes.ok) {
          const errBody = await putRes.text().catch(() => '');
          throw new ProviderHttpError(
            'tiktok',
            putRes.status,
            `Falha ao enviar chunk ${chunk.index + 1}/${totalChunkCount} para o TikTok (HTTP ${putRes.status}${errBody ? `: ${errBody.slice(0, 200)}` : ''}).`
          );
        }
      }
    } finally {
      await handle.close();
    }

    // Polling curto de confirmação de processamento
    let rawStatus = 'PROCESSING_UPLOAD';
    for (let attempt = 0; attempt < 15; attempt++) {
      await sleep(2500);
      const stRes = await fetch(TIKTOK_PUBLISH_STATUS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8'
        },
        body: JSON.stringify({ publish_id: publishId })
      });
      const stJson = (await stRes.json().catch(() => ({}))) as {
        data?: { status?: string; fail_reason?: string; publicaly_available_post_id?: string[] };
      };
      rawStatus = stJson.data?.status || rawStatus;
      if (rawStatus === 'PUBLISH_COMPLETE') {
        const postId = stJson.data?.publicaly_available_post_id?.[0] || publishId;
        return {
          externalPostId: postId,
          externalUrl: null,
          rawStatus
        };
      }
      if (rawStatus === 'FAILED') {
        throw new ProviderHttpError(
          'tiktok',
          400,
          stJson.data?.fail_reason || 'TikTok falhou ao processar o vídeo.'
        );
      }
    }

    return {
      externalPostId: publishId,
      externalUrl: null,
      rawStatus
    };
  }
};

function buildTikTokCaption(tk?: PublishMetadataByProvider['tiktok']): string {
  const base = (tk?.caption || '').trim();
  const tags = (tk?.hashtags || [])
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`));
  if (!tags.length) return base;
  return base ? `${base}\n\n${tags.join(' ')}` : tags.join(' ');
}
