export type SocialProvider = 'tiktok' | 'youtube' | 'instagram';

export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ['tiktok', 'youtube', 'instagram'] as const;

export function isSocialProvider(value: string): value is SocialProvider {
  return value === 'tiktok' || value === 'youtube' || value === 'instagram';
}

export interface SocialAccountRecord {
  id: string;
  userId: string;
  provider: SocialProvider;
  providerAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null; // epoch ms
  scopes: string[];
  meta?: {
    igUserId?: string;
    facebookPageId?: string;
    facebookPageName?: string;
    channelId?: string;
    openId?: string;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Safe DTO returned to Client Components and API responses.
 * NEVER includes accessToken, refreshToken, or provider secrets.
 */
export interface PublicSocialAccount {
  id: string;
  provider: SocialProvider;
  providerAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  expiresAt: number | null;
  scopes: string[];
  connectedAt: string;
  updatedAt: string;
}

export interface ProviderConfigStatus {
  provider: SocialProvider;
  label: string;
  configured: boolean;
  sandboxMode?: boolean;
  missingEnvVars: string[];
  account: PublicSocialAccount | null;
}

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
  scopes: string[];
  providerAccountId?: string;
  meta?: SocialAccountRecord['meta'];
}

export interface ProviderProfile {
  providerAccountId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  meta?: SocialAccountRecord['meta'];
}

export interface VerticalCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TimedCaptionSprite {
  /** Início relativo ao trecho cortado (segundos a partir de 0) */
  startSec: number;
  /** Fim relativo ao trecho cortado (segundos a partir de 0) */
  endSec: number;
  /** Posição X em pixels no canvas 720x1280 */
  x: number;
  /** Posição Y em pixels no canvas 720x1280 */
  y: number;
  /** PNG RGBA recortado ao bloco da legenda (data:image/png;base64,...) */
  pngDataUrl: string;
}

export interface VerticalCropConfig {
  layoutMode: 'split' | 'full';
  camRect: VerticalCropRect;
  gameRect: VerticalCropRect;
  /** Tempo inicial do corte em segundos (opcional, padrão 0) */
  trimStartSec?: number;
  /** Tempo final do corte em segundos (opcional, padrão duração total do clipe) */
  trimEndSec?: number;
  /** Volume do áudio original do clipe (0 a 1.0, padrão 1.0) */
  clipVolume?: number;
  /** Camada PNG 720x1280 transparente (data:image/png;base64,...) com textos livres e logo/marca d'água */
  overlayPngDataUrl?: string | null;
  /** Legendas dinâmicas temporizadas renderizadas em PNG RGBA (sincronizadas no FFmpeg via enable=between) */
  timedCaptions?: TimedCaptionSprite[];
}

export interface StagedMediaRecord {
  id: string;
  userId: string;
  filePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  publicUrl: string;
  /** Indica se a marca d'água escrita translúcida do Viral Radar já foi aplicada ao MP4 */
  watermarked?: boolean;
  createdAt: number;
  expiresAt: number;
}

export type TikTokPrivacyLevel =
  | 'PUBLIC_TO_EVERYONE'
  | 'MUTUAL_FOLLOW_FRIENDS'
  | 'FOLLOWER_OF_CREATOR'
  | 'SELF_ONLY';

export interface TikTokCreatorInfo {
  creatorAvatarUrl: string | null;
  creatorUsername: string;
  creatorNickname: string;
  privacyLevelOptions: TikTokPrivacyLevel[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoPostDurationSec: number;
  isSandboxApp: boolean;
}

export interface TikTokPublishMetadata {
  caption: string;
  hashtags?: string[];
  privacy: TikTokPrivacyLevel;
  disableComment?: boolean;
  disableDuet?: boolean;
  disableStitch?: boolean;
  brandContentToggle?: boolean;
  brandOrganicToggle?: boolean;
}

export interface YouTubePublishMetadata {
  title: string;
  description: string;
  tags?: string[];
  privacy: 'public' | 'unlisted' | 'private';
  madeForKids?: boolean;
}

export interface InstagramPublishMetadata {
  caption: string;
  hashtags?: string[];
  shareToFeed?: boolean;
}

export interface PublishMetadataByProvider {
  tiktok?: TikTokPublishMetadata;
  youtube?: YouTubePublishMetadata;
  instagram?: InstagramPublishMetadata;
}

export interface ClipValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PublishOutcome {
  externalPostId: string | null;
  externalUrl: string | null;
  rawStatus?: string;
}

export type PublishTargetState = 'pending' | 'publishing' | 'published' | 'error';

export interface PublishJobTarget {
  provider: SocialProvider;
  accountId: string;
  handle: string;
  status: PublishTargetState;
  externalPostId: string | null;
  externalUrl: string | null;
  errorMessage: string | null;
  updatedAt: string;
}

export interface PublishJobRecord {
  id: string;
  userId: string;
  stagedMediaId: string;
  clipTitle: string;
  status: PublishTargetState;
  targets: PublishJobTarget[];
  createdAt: string;
  updatedAt: string;
}

export interface SocialProviderAdapter {
  readonly provider: SocialProvider;
  readonly label: string;
  readonly usesPkce: boolean;

  isConfigured(): { configured: boolean; missingEnvVars: string[] };
  getRedirectUri(baseUrl: string): string;
  getAuthUrl(params: {
    state: string;
    codeChallenge?: string;
    redirectUri: string;
    extraScopes?: string[];
  }): string;
  exchangeCode(params: {
    code: string;
    codeVerifier?: string;
    redirectUri: string;
  }): Promise<OAuthTokenBundle>;
  refreshAccessToken(account: SocialAccountRecord): Promise<OAuthTokenBundle>;
  fetchProfile(accessToken: string, tokenBundle?: OAuthTokenBundle): Promise<ProviderProfile>;
  revokeToken?(account: SocialAccountRecord): Promise<void>;
  validateClip(params: {
    media: Pick<StagedMediaRecord, 'durationSeconds' | 'width' | 'height' | 'sizeBytes' | 'mimeType' | 'publicUrl'>;
    metadata: PublishMetadataByProvider;
  }): ClipValidationResult;
  publishVideo(params: {
    account: SocialAccountRecord;
    accessToken: string;
    media: StagedMediaRecord;
    metadata: PublishMetadataByProvider;
  }): Promise<PublishOutcome>;
}
