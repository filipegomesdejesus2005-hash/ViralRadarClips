import { ProviderHttpError, TIKTOK_ANALYTICS_SCOPES } from './providers/tiktok';
import { getSocialIntegrationsStore, toPublicSocialAccount } from './store';
import { withAutoRefresh } from './tokenManager';
import type { PublicSocialAccount, SocialAccountRecord } from './types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isPostgresConfigured, dbQuery } = require('../../../services/postgresDb') as {
  isPostgresConfigured: () => boolean;
  dbQuery: <R = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ) => Promise<{ rows: R[] }>;
};

export type TikTokAnalyticsPeriod = '7d' | '30d' | '90d' | 'all';

export interface TikTokAccountStats {
  followerCount: number | null;
  followingCount: number | null;
  likesCount: number | null;
  videoCount: number | null;
}

export interface TikTokVideoMetric {
  id: string;
  title: string;
  videoDescription: string;
  coverImageUrl: string;
  shareUrl: string;
  createTimeMs: number;
  createdAtIso: string;
  duration: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  totalInteractions: number;
  engagementRate: number;
  badges: Array<'most_viewed' | 'most_liked' | 'most_commented' | 'top_engagement'>;
}

export interface TikTokTimelinePoint {
  key: string;
  label: string;
  fullDateLabel: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  interactions: number;
  videosCount: number;
  engagementRate: number;
  avgViewsBaseline: number;
  avgLikesBaseline: number;
}

export interface TikTokPerVideoPoint {
  id: string;
  shortLabel: string;
  dateLabel: string;
  title: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  interactions: number;
  engagementRate: number;
  shareUrl: string;
}

export interface TikTokHighlights {
  mostViewed: TikTokVideoMetric | null;
  mostLiked: TikTokVideoMetric | null;
  mostCommented: TikTokVideoMetric | null;
  mostShared: TikTokVideoMetric | null;
  highestEngagement: TikTokVideoMetric | null;
}

export interface TikTokDailySnapshot {
  snapshotDate: string;
  followerCount: number;
  followingCount: number;
  likesCount: number;
  videoCount: number;
  sampledViews: number;
  sampledLikes: number;
  sampledComments: number;
  sampledShares: number;
  engagementRate: number;
}

export interface TikTokPeriodSummary {
  analyzedVideosCount: number;
  totalFetchedVideosCount: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalInteractions: number;
  avgViewsPerVideo: number;
  avgLikesPerVideo: number;
  avgInteractionsPerVideo: number;
  engagementRate: number;
  comparison: {
    hasComparablePeriod: boolean;
    viewsDeltaPct: number | null;
    likesDeltaPct: number | null;
    engagementDeltaPts: number | null;
  };
}

export interface TikTokAnalyticsPayload {
  status: 'ok' | 'not_connected' | 'missing_scopes' | 'demo' | 'error';
  isDemo: boolean;
  period: TikTokAnalyticsPeriod;
  syncedAtIso: string;
  cached: boolean;
  reconnectUrl: string;
  missingScopes: string[];
  errorMessage?: string;
  account: PublicSocialAccount | null;
  accountStats: TikTokAccountStats | null;
  summary: TikTokPeriodSummary;
  highlights: TikTokHighlights;
  timeline: TikTokTimelinePoint[];
  perVideoSeries: TikTokPerVideoPoint[];
  videos: TikTokVideoMetric[];
  snapshots: TikTokDailySnapshot[];
}

const TIKTOK_USER_STATS_URL =
  'https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,follower_count,following_count,likes_count,video_count';
const TIKTOK_VIDEO_LIST_URL =
  'https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,create_time,duration,view_count,like_count,comment_count,share_count';

const ANALYTICS_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos
const MAX_VIDEO_PAGES = 6; // até 120 vídeos por sincronização (20 por página na Display API v2)

interface RawCachedTikTokFetch {
  fetchedAtMs: number;
  syncedAtIso: string;
  accountStats: TikTokAccountStats;
  rawVideos: RawTikTokVideoItem[];
  missingScopes: string[];
}

interface RawTikTokVideoItem {
  id?: string;
  title?: string;
  video_description?: string;
  cover_image_url?: string;
  share_url?: string;
  create_time?: number | string;
  duration?: number;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  share_count?: number;
}

const rawAnalyticsCache = new Map<string, RawCachedTikTokFetch>();

export function clearTikTokAnalyticsCache(userId?: string): void {
  if (!userId) {
    rawAnalyticsCache.clear();
    return;
  }
  for (const key of Array.from(rawAnalyticsCache.keys())) {
    if (key.startsWith(`${userId}::`)) {
      rawAnalyticsCache.delete(key);
    }
  }
}

export function parseAnalyticsPeriod(raw: string | null | undefined): TikTokAnalyticsPeriod {
  if (raw === '7d' || raw === '30d' || raw === '90d' || raw === 'all') {
    return raw;
  }
  return '30d';
}

export function computeEngagementRate(
  likes: number,
  comments: number,
  shares: number,
  views: number
): number {
  const safeViews = Math.max(0, Number(views) || 0);
  if (safeViews <= 0) return 0;
  const interactions =
    Math.max(0, Number(likes) || 0) +
    Math.max(0, Number(comments) || 0) +
    Math.max(0, Number(shares) || 0);
  return Math.round((interactions / safeViews) * 10000) / 100;
}

function emptySummary(): TikTokPeriodSummary {
  return {
    analyzedVideosCount: 0,
    totalFetchedVideosCount: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
    totalInteractions: 0,
    avgViewsPerVideo: 0,
    avgLikesPerVideo: 0,
    avgInteractionsPerVideo: 0,
    engagementRate: 0,
    comparison: {
      hasComparablePeriod: false,
      viewsDeltaPct: null,
      likesDeltaPct: null,
      engagementDeltaPts: null
    }
  };
}

function emptyHighlights(): TikTokHighlights {
  return {
    mostViewed: null,
    mostLiked: null,
    mostCommented: null,
    mostShared: null,
    highestEngagement: null
  };
}

function isScopeError(status: number, code?: string, message?: string): boolean {
  const combined = `${code || ''} ${message || ''}`.toLowerCase();
  if (
    combined.includes('scope_not_authorized') ||
    combined.includes('invalid_scope') ||
    combined.includes('permission') ||
    combined.includes('user did not authorize')
  ) {
    return true;
  }
  return status === 403 && combined.includes('scope');
}

function normalizeEpochToMs(rawCreateTime?: number | string): number {
  const num = Number(rawCreateTime);
  if (!Number.isFinite(num) || num <= 0) return Date.now();
  return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
}

function normalizeRawVideos(items: RawTikTokVideoItem[], handle?: string): TikTokVideoMetric[] {
  const cleanHandle = (handle || '').replace(/^@/, '');
  const seen = new Set<string>();
  const normalized: TikTokVideoMetric[] = [];

  for (const item of items) {
    const id = String(item.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const viewCount = Math.max(0, Number(item.view_count) || 0);
    const likeCount = Math.max(0, Number(item.like_count) || 0);
    const commentCount = Math.max(0, Number(item.comment_count) || 0);
    const shareCount = Math.max(0, Number(item.share_count) || 0);
    const totalInteractions = likeCount + commentCount + shareCount;
    const createTimeMs = normalizeEpochToMs(item.create_time);
    const rawTitle = String(item.title || item.video_description || '').trim();
    const title = rawTitle || 'Corte publicado no TikTok';
    const fallbackShareUrl = cleanHandle
      ? `https://www.tiktok.com/@${cleanHandle}/video/${id}`
      : `https://www.tiktok.com/video/${id}`;

    normalized.push({
      id,
      title,
      videoDescription: String(item.video_description || item.title || '').trim(),
      coverImageUrl: String(item.cover_image_url || '').trim(),
      shareUrl: String(item.share_url || '').trim() || fallbackShareUrl,
      createTimeMs,
      createdAtIso: new Date(createTimeMs).toISOString(),
      duration: Math.max(0, Number(item.duration) || 0),
      viewCount,
      likeCount,
      commentCount,
      shareCount,
      totalInteractions,
      engagementRate: computeEngagementRate(likeCount, commentCount, shareCount, viewCount),
      badges: []
    });
  }

  return normalized.sort((a, b) => b.createTimeMs - a.createTimeMs);
}

function periodToDays(period: TikTokAnalyticsPeriod): number | null {
  if (period === '7d') return 7;
  if (period === '30d') return 30;
  if (period === '90d') return 90;
  return null;
}

function formatDayBucket(ms: number): { key: string; label: string; fullDateLabel: string } {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}`,
    label: `${dd}/${mm}`,
    fullDateLabel: `${dd}/${mm}/${yyyy}`
  };
}

function formatWeekBucket(ms: number): { key: string; label: string; fullDateLabel: string } {
  const d = new Date(ms);
  const day = d.getDay();
  const diffToMonday = (day + 6) % 7;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const mDd = String(monday.getDate()).padStart(2, '0');
  const mMm = String(monday.getMonth() + 1).padStart(2, '0');
  const sDd = String(sunday.getDate()).padStart(2, '0');
  const sMm = String(sunday.getMonth() + 1).padStart(2, '0');
  const yyyy = monday.getFullYear();
  return {
    key: `${yyyy}-W-${mMm}-${mDd}`,
    label: `${mDd}/${mMm}`,
    fullDateLabel: `Semana ${mDd}/${mMm} – ${sDd}/${sMm}/${yyyy}`
  };
}

export function computeDerivedAnalyticsForPeriod(
  allVideos: TikTokVideoMetric[],
  period: TikTokAnalyticsPeriod,
  nowMs = Date.now()
): {
  summary: TikTokPeriodSummary;
  highlights: TikTokHighlights;
  timeline: TikTokTimelinePoint[];
  perVideoSeries: TikTokPerVideoPoint[];
  videos: TikTokVideoMetric[];
} {
  const days = periodToDays(period);
  const cutoffMs = days != null ? nowMs - days * 24 * 60 * 60 * 1000 : null;
  const prevCutoffMs = days != null ? nowMs - days * 2 * 24 * 60 * 60 * 1000 : null;

  const filtered = cutoffMs != null
    ? allVideos.filter((v) => v.createTimeMs >= cutoffMs)
    : [...allVideos];

  const previousPeriodVideos =
    cutoffMs != null && prevCutoffMs != null
      ? allVideos.filter((v) => v.createTimeMs >= prevCutoffMs && v.createTimeMs < cutoffMs)
      : [];

  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let totalShares = 0;

  for (const v of filtered) {
    totalViews += v.viewCount;
    totalLikes += v.likeCount;
    totalComments += v.commentCount;
    totalShares += v.shareCount;
  }

  const totalInteractions = totalLikes + totalComments + totalShares;
  const count = filtered.length;
  const avgViewsPerVideo = count > 0 ? Math.round(totalViews / count) : 0;
  const avgLikesPerVideo = count > 0 ? Math.round(totalLikes / count) : 0;
  const avgInteractionsPerVideo = count > 0 ? Math.round(totalInteractions / count) : 0;
  const engagementRate = computeEngagementRate(totalLikes, totalComments, totalShares, totalViews);

  let hasComparablePeriod = false;
  let viewsDeltaPct: number | null = null;
  let likesDeltaPct: number | null = null;
  let engagementDeltaPts: number | null = null;

  if (previousPeriodVideos.length > 0) {
    hasComparablePeriod = true;
    const prevViews = previousPeriodVideos.reduce((acc, v) => acc + v.viewCount, 0);
    const prevLikes = previousPeriodVideos.reduce((acc, v) => acc + v.likeCount, 0);
    const prevComments = previousPeriodVideos.reduce((acc, v) => acc + v.commentCount, 0);
    const prevShares = previousPeriodVideos.reduce((acc, v) => acc + v.shareCount, 0);
    const prevEng = computeEngagementRate(prevLikes, prevComments, prevShares, prevViews);

    if (prevViews > 0) {
      viewsDeltaPct = Math.round(((totalViews - prevViews) / prevViews) * 1000) / 10;
    }
    if (prevLikes > 0) {
      likesDeltaPct = Math.round(((totalLikes - prevLikes) / prevLikes) * 1000) / 10;
    }
    engagementDeltaPts = Math.round((engagementRate - prevEng) * 100) / 100;
  }

  const pickMax = (
    list: TikTokVideoMetric[],
    getter: (v: TikTokVideoMetric) => number
  ): TikTokVideoMetric | null => {
    if (list.length === 0) return null;
    return list.reduce<TikTokVideoMetric | null>((best, curr) => {
      if (!best) return curr;
      const diff = getter(curr) - getter(best);
      if (diff !== 0) return diff > 0 ? curr : best;
      return curr.viewCount > best.viewCount ? curr : best;
    }, null);
  };

  const mostViewedBase = pickMax(filtered, (v) => v.viewCount);
  const mostLikedBase = pickMax(filtered, (v) => v.likeCount);
  const mostCommentedBase = pickMax(filtered, (v) => v.commentCount);
  const mostSharedBase = pickMax(filtered, (v) => v.shareCount);

  const engPool = filtered.filter((v) => v.viewCount >= 10);
  const highestEngagementBase = pickMax(
    engPool.length > 0 ? engPool : filtered,
    (v) => v.engagementRate
  );

  const videosWithBadges: TikTokVideoMetric[] = filtered.map((v) => {
    const badges: TikTokVideoMetric['badges'] = [];
    if (mostViewedBase && v.id === mostViewedBase.id && v.viewCount > 0) {
      badges.push('most_viewed');
    }
    if (mostLikedBase && v.id === mostLikedBase.id && v.likeCount > 0) {
      badges.push('most_liked');
    }
    if (mostCommentedBase && v.id === mostCommentedBase.id && v.commentCount > 0) {
      badges.push('most_commented');
    }
    if (highestEngagementBase && v.id === highestEngagementBase.id && v.engagementRate > 0) {
      badges.push('top_engagement');
    }
    return { ...v, badges };
  });

  const byId = new Map(videosWithBadges.map((v) => [v.id, v]));
  const highlights: TikTokHighlights = {
    mostViewed: mostViewedBase ? byId.get(mostViewedBase.id) || mostViewedBase : null,
    mostLiked: mostLikedBase ? byId.get(mostLikedBase.id) || mostLikedBase : null,
    mostCommented: mostCommentedBase ? byId.get(mostCommentedBase.id) || mostCommentedBase : null,
    mostShared: mostSharedBase ? byId.get(mostSharedBase.id) || mostSharedBase : null,
    highestEngagement: highestEngagementBase
      ? byId.get(highestEngagementBase.id) || highestEngagementBase
      : null
  };

  // Agrupamento temporal por data de publicação (diário para 7d/30d; semanal se período > 45 dias e muitos dias distintos)
  const oldestMs =
    videosWithBadges.length > 0
      ? Math.min(...videosWithBadges.map((v) => v.createTimeMs))
      : nowMs;
  const spanDays = (nowMs - oldestMs) / (24 * 60 * 60 * 1000);
  const useWeeklyBuckets = (period === '90d' || period === 'all') && spanDays > 45;

  const bucketMap = new Map<
    string,
    {
      key: string;
      label: string;
      fullDateLabel: string;
      sortMs: number;
      views: number;
      likes: number;
      comments: number;
      shares: number;
      videosCount: number;
    }
  >();

  // Para 7d, preenche os 7 dias contínuos para curva suave sem buracos visuais
  if (period === '7d') {
    for (let i = 6; i >= 0; i -= 1) {
      const dayMs = nowMs - i * 24 * 60 * 60 * 1000;
      const b = formatDayBucket(dayMs);
      bucketMap.set(b.key, {
        ...b,
        sortMs: dayMs,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        videosCount: 0
      });
    }
  }

  for (const v of [...videosWithBadges].sort((a, b) => a.createTimeMs - b.createTimeMs)) {
    const b = useWeeklyBuckets
      ? formatWeekBucket(v.createTimeMs)
      : formatDayBucket(v.createTimeMs);
    const existing = bucketMap.get(b.key);
    if (existing) {
      existing.views += v.viewCount;
      existing.likes += v.likeCount;
      existing.comments += v.commentCount;
      existing.shares += v.shareCount;
      existing.videosCount += 1;
    } else {
      bucketMap.set(b.key, {
        ...b,
        sortMs: v.createTimeMs,
        views: v.viewCount,
        likes: v.likeCount,
        comments: v.commentCount,
        shares: v.shareCount,
        videosCount: 1
      });
    }
  }

  const orderedBuckets = Array.from(bucketMap.values()).sort((a, b) => a.sortMs - b.sortMs);
  const bucketCount = orderedBuckets.length || 1;
  const avgBucketViews = Math.round(totalViews / bucketCount);
  const avgBucketLikes = Math.round(totalLikes / bucketCount);

  const timeline: TikTokTimelinePoint[] = orderedBuckets.map((b) => ({
    key: b.key,
    label: b.label,
    fullDateLabel: b.fullDateLabel,
    views: b.views,
    likes: b.likes,
    comments: b.comments,
    shares: b.shares,
    interactions: b.likes + b.comments + b.shares,
    videosCount: b.videosCount,
    engagementRate: computeEngagementRate(b.likes, b.comments, b.shares, b.views),
    avgViewsBaseline: avgBucketViews,
    avgLikesBaseline: avgBucketLikes
  }));

  // Série por vídeo individual (até 16 vídeos recentes em ordem cronológica para gráficos de evolução e barras)
  const recentChronological = [...videosWithBadges]
    .slice(0, 16)
    .reverse();

  const perVideoSeries: TikTokPerVideoPoint[] = recentChronological.map((v, idx) => {
    const day = formatDayBucket(v.createTimeMs);
    return {
      id: v.id,
      shortLabel: `#${idx + 1} · ${day.label}`,
      dateLabel: day.label,
      title: v.title,
      views: v.viewCount,
      likes: v.likeCount,
      comments: v.commentCount,
      shares: v.shareCount,
      interactions: v.totalInteractions,
      engagementRate: v.engagementRate,
      shareUrl: v.shareUrl
    };
  });

  return {
    summary: {
      analyzedVideosCount: count,
      totalFetchedVideosCount: allVideos.length,
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      totalInteractions,
      avgViewsPerVideo,
      avgLikesPerVideo,
      avgInteractionsPerVideo,
      engagementRate,
      comparison: {
        hasComparablePeriod,
        viewsDeltaPct,
        likesDeltaPct,
        engagementDeltaPts
      }
    },
    highlights,
    timeline,
    perVideoSeries,
    videos: videosWithBadges
  };
}

async function persistAndLoadRealDailySnapshots(params: {
  userId: string;
  providerAccountId: string;
  accountStats: TikTokAccountStats;
  allVideos: TikTokVideoMetric[];
}): Promise<TikTokDailySnapshot[]> {
  if (!isPostgresConfigured()) return [];

  const { userId, providerAccountId, accountStats, allVideos } = params;
  const sampledViews = allVideos.reduce((acc, v) => acc + v.viewCount, 0);
  const sampledLikes = allVideos.reduce((acc, v) => acc + v.likeCount, 0);
  const sampledComments = allVideos.reduce((acc, v) => acc + v.commentCount, 0);
  const sampledShares = allVideos.reduce((acc, v) => acc + v.shareCount, 0);
  const engRate = computeEngagementRate(
    sampledLikes,
    sampledComments,
    sampledShares,
    sampledViews
  );

  try {
    await dbQuery(
      `INSERT INTO tiktok_analytics_snapshots (
        user_id, provider_account_id, snapshot_date,
        follower_count, following_count, likes_count, video_count,
        sampled_views, sampled_likes, sampled_comments, sampled_shares,
        engagement_rate, updated_at
      ) VALUES (
        $1, $2, CURRENT_DATE,
        $3, $4, $5, $6,
        $7, $8, $9, $10,
        $11, NOW()
      )
      ON CONFLICT (user_id, provider_account_id, snapshot_date) DO UPDATE SET
        follower_count = EXCLUDED.follower_count,
        following_count = EXCLUDED.following_count,
        likes_count = EXCLUDED.likes_count,
        video_count = EXCLUDED.video_count,
        sampled_views = EXCLUDED.sampled_views,
        sampled_likes = EXCLUDED.sampled_likes,
        sampled_comments = EXCLUDED.sampled_comments,
        sampled_shares = EXCLUDED.sampled_shares,
        engagement_rate = EXCLUDED.engagement_rate,
        updated_at = NOW()`,
      [
        userId,
        providerAccountId,
        accountStats.followerCount ?? 0,
        accountStats.followingCount ?? 0,
        accountStats.likesCount ?? sampledLikes,
        accountStats.videoCount ?? allVideos.length,
        sampledViews,
        sampledLikes,
        sampledComments,
        sampledShares,
        engRate
      ]
    );

    const { rows } = await dbQuery<{
      snapshot_date: Date | string;
      follower_count: string | number;
      following_count: string | number;
      likes_count: string | number;
      video_count: string | number;
      sampled_views: string | number;
      sampled_likes: string | number;
      sampled_comments: string | number;
      sampled_shares: string | number;
      engagement_rate: string | number;
    }>(
      `SELECT snapshot_date, follower_count, following_count, likes_count, video_count,
              sampled_views, sampled_likes, sampled_comments, sampled_shares, engagement_rate
         FROM tiktok_analytics_snapshots
        WHERE user_id = $1 AND provider_account_id = $2
        ORDER BY snapshot_date ASC
        LIMIT 90`,
      [userId, providerAccountId]
    );

    return rows.map((r) => ({
      snapshotDate:
        r.snapshot_date instanceof Date
          ? r.snapshot_date.toISOString().slice(0, 10)
          : String(r.snapshot_date).slice(0, 10),
      followerCount: Number(r.follower_count) || 0,
      followingCount: Number(r.following_count) || 0,
      likesCount: Number(r.likes_count) || 0,
      videoCount: Number(r.video_count) || 0,
      sampledViews: Number(r.sampled_views) || 0,
      sampledLikes: Number(r.sampled_likes) || 0,
      sampledComments: Number(r.sampled_comments) || 0,
      sampledShares: Number(r.sampled_shares) || 0,
      engagementRate: Number(r.engagement_rate) || 0
    }));
  } catch (err) {
    console.warn('Falha ao gravar/ler snapshot diário de analytics do TikTok:', err);
    return [];
  }
}

async function fetchTikTokDisplayApiRaw(
  accessToken: string,
  account: SocialAccountRecord,
  fetchImpl: typeof fetch = fetch
): Promise<{
  accountStats: TikTokAccountStats;
  rawVideos: RawTikTokVideoItem[];
  missingScopes: string[];
}> {
  const missingScopes = new Set<string>();
  const grantedScopes = new Set((account.scopes || []).map((s) => s.trim()));

  let accountStats: TikTokAccountStats = {
    followerCount: null,
    followingCount: null,
    likesCount: null,
    videoCount: null
  };

  // 1. Estatísticas da conta (user.info.stats)
  try {
    const statsRes = await fetchImpl(TIKTOK_USER_STATS_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (statsRes.status === 401) {
      const errJson = (await statsRes.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string };
      };
      if (!isScopeError(401, errJson.error?.code, errJson.error?.message)) {
        throw new ProviderHttpError(
          'tiktok',
          401,
          errJson.error?.message || 'Token de acesso do TikTok expirado.'
        );
      }
      missingScopes.add('user.info.stats');
    } else {
      const statsJson = (await statsRes.json().catch(() => ({}))) as {
        data?: {
          user?: {
            follower_count?: number;
            following_count?: number;
            likes_count?: number;
            video_count?: number;
          };
        };
        error?: { code?: string; message?: string };
      };

      if (
        !statsRes.ok ||
        (statsJson.error?.code && statsJson.error.code !== 'ok')
      ) {
        if (
          isScopeError(
            statsRes.status,
            statsJson.error?.code,
            statsJson.error?.message
          ) ||
          !grantedScopes.has('user.info.stats')
        ) {
          missingScopes.add('user.info.stats');
        }
      } else if (statsJson.data?.user) {
        const u = statsJson.data.user;
        accountStats = {
          followerCount: u.follower_count != null ? Number(u.follower_count) : null,
          followingCount: u.following_count != null ? Number(u.following_count) : null,
          likesCount: u.likes_count != null ? Number(u.likes_count) : null,
          videoCount: u.video_count != null ? Number(u.video_count) : null
        };
      }
    }
  } catch (err) {
    if (err instanceof ProviderHttpError && err.status === 401) {
      throw err;
    }
    if (!grantedScopes.has('user.info.stats')) {
      missingScopes.add('user.info.stats');
    }
  }

  // 2. Lista paginada de vídeos (video.list via cursor)
  const rawVideos: RawTikTokVideoItem[] = [];
  let cursor: number | string | null = null;

  for (let page = 0; page < MAX_VIDEO_PAGES; page += 1) {
    const bodyPayload: Record<string, unknown> = { max_count: 20 };
    if (cursor != null) {
      bodyPayload.cursor = cursor;
    }

    const listRes = await fetchImpl(TIKTOK_VIDEO_LIST_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8'
      },
      body: JSON.stringify(bodyPayload)
    });

    const listJson = (await listRes.json().catch(() => ({}))) as {
      data?: {
        videos?: RawTikTokVideoItem[];
        cursor?: number | string;
        has_more?: boolean;
      };
      error?: { code?: string; message?: string };
    };

    if (listRes.status === 401) {
      if (!isScopeError(401, listJson.error?.code, listJson.error?.message)) {
        throw new ProviderHttpError(
          'tiktok',
          401,
          listJson.error?.message || 'Token de acesso do TikTok expirado.'
        );
      }
      missingScopes.add('video.list');
      break;
    }

    if (!listRes.ok || (listJson.error?.code && listJson.error.code !== 'ok')) {
      if (
        isScopeError(listRes.status, listJson.error?.code, listJson.error?.message) ||
        !grantedScopes.has('video.list')
      ) {
        missingScopes.add('video.list');
        break;
      }
      throw new ProviderHttpError(
        'tiktok',
        listRes.status || 502,
        listJson.error?.message || 'Falha ao consultar lista de vídeos na TikTok Display API v2.'
      );
    }

    const pageItems = Array.isArray(listJson.data?.videos) ? listJson.data!.videos! : [];
    rawVideos.push(...pageItems);

    if (!listJson.data?.has_more || listJson.data?.cursor == null || pageItems.length === 0) {
      break;
    }
    cursor = listJson.data.cursor;
  }

  return {
    accountStats,
    rawVideos,
    missingScopes: Array.from(missingScopes)
  };
}

/**
 * Modo Demo estritamente opt-in (nunca misturado com dados reais; rotulado com isDemo: true).
 */
export function buildTikTokDemoAnalyticsPayload(
  period: TikTokAnalyticsPeriod,
  connectedAccount: PublicSocialAccount | null = null,
  missingScopes: string[] = []
): TikTokAnalyticsPayload {
  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const demoSpecs = [
    { daysAgo: 1, title: 'Clutch insano 1v5 no final do mapa #cortes #fps', views: 184200, likes: 24100, comments: 842, shares: 3120, dur: 38 },
    { daysAgo: 2, title: 'Reação ao vivo quando caiu o drop lendário!', views: 96400, likes: 11850, comments: 410, shares: 1490, dur: 29 },
    { daysAgo: 3, title: 'Esse timing na live não tem explicação 😂', views: 142800, likes: 19300, comments: 730, shares: 2680, dur: 44 },
    { daysAgo: 5, title: 'Setup novo + teste de áudio em 9:16 no estúdio', views: 53900, likes: 6420, comments: 295, shares: 610, dur: 31 },
    { daysAgo: 6, title: 'Top 3 jogadas da semana na Twitch & Kick', views: 118500, likes: 15100, comments: 520, shares: 1940, dur: 52 },
    { daysAgo: 9, title: 'Quando o chat avisou 2 segundos antes do susto', views: 228900, likes: 31400, comments: 1290, shares: 4750, dur: 27 },
    { daysAgo: 12, title: 'Análise rápida da atualização nova em 40 segundos', views: 67400, likes: 7890, comments: 380, shares: 920, dur: 41 },
    { daysAgo: 15, title: 'Highlight da maratona de 12 horas ao vivo', views: 89300, likes: 10400, comments: 415, shares: 1180, dur: 49 },
    { daysAgo: 19, title: 'A call mais caótica da squad inteira #gaming', views: 164000, likes: 21900, comments: 960, shares: 3410, dur: 36 },
    { daysAgo: 23, title: 'Comparando sensibilidade antiga vs nova na ranked', views: 74100, likes: 8320, comments: 340, shares: 870, dur: 46 },
    { daysAgo: 27, title: 'Momento histórico do campeonato ontem à noite', views: 312000, likes: 42800, comments: 1840, shares: 6290, dur: 58 },
    { daysAgo: 38, title: 'Bastidores dos cortes mais virais do mês', views: 94500, likes: 11200, comments: 455, shares: 1340, dur: 34 },
    { daysAgo: 52, title: 'Como enquadrar webcam + gameplay sem distorcer', views: 128000, likes: 17600, comments: 690, shares: 2890, dur: 47 },
    { daysAgo: 74, title: 'Primeiro corte viral batendo 200 mil views!', views: 214000, likes: 27900, comments: 1120, shares: 3980, dur: 33 }
  ];

  const rawItems: RawTikTokVideoItem[] = demoSpecs.map((item, idx) => ({
    id: `demo_vid_${idx + 1}`,
    title: item.title,
    video_description: item.title,
    cover_image_url: '',
    share_url: 'https://www.tiktok.com',
    create_time: Math.floor((nowMs - item.daysAgo * dayMs) / 1000),
    duration: item.dur,
    view_count: item.views,
    like_count: item.likes,
    comment_count: item.comments,
    share_count: item.shares
  }));

  const normalized = normalizeRawVideos(rawItems, connectedAccount?.handle || '@mododemo');
  const derived = computeDerivedAnalyticsForPeriod(normalized, period, nowMs);

  return {
    status: 'demo',
    isDemo: true,
    period,
    syncedAtIso: new Date(nowMs).toISOString(),
    cached: false,
    reconnectUrl: '/api/integrations/tiktok/connect?scopes=analytics&returnTo=/analytics',
    missingScopes,
    account: connectedAccount || {
      id: 'demo_tiktok',
      provider: 'tiktok',
      providerAccountId: 'demo_open_id',
      handle: '@viralradar.demo',
      displayName: 'Modo Demonstração (Ilustrativo)',
      avatarUrl: null,
      expiresAt: null,
      scopes: ['user.info.basic', 'video.publish', ...TIKTOK_ANALYTICS_SCOPES],
      connectedAt: new Date(nowMs).toISOString(),
      updatedAt: new Date(nowMs).toISOString()
    },
    accountStats: {
      followerCount: 48200,
      followingCount: 124,
      likesCount: 912400,
      videoCount: 86
    },
    summary: derived.summary,
    highlights: derived.highlights,
    timeline: derived.timeline,
    perVideoSeries: derived.perVideoSeries,
    videos: derived.videos,
    snapshots: []
  };
}

export async function getTikTokAnalyticsForUser(params: {
  userId: string;
  period: TikTokAnalyticsPeriod;
  forceRefresh?: boolean;
  demoMode?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<TikTokAnalyticsPayload> {
  const {
    userId,
    period,
    forceRefresh = false,
    demoMode = false,
    fetchImpl = fetch
  } = params;
  const reconnectUrl = '/api/integrations/tiktok/connect?scopes=analytics&returnTo=/analytics';

  const store = getSocialIntegrationsStore();
  const storedAccount = store.getAccount(userId, 'tiktok');
  const publicAccount = storedAccount ? toPublicSocialAccount(storedAccount) : null;

  if (demoMode) {
    const missing = storedAccount
      ? TIKTOK_ANALYTICS_SCOPES.filter((s) => !(storedAccount.scopes || []).includes(s))
      : [...TIKTOK_ANALYTICS_SCOPES];
    return buildTikTokDemoAnalyticsPayload(period, publicAccount, missing);
  }

  if (!storedAccount) {
    return {
      status: 'not_connected',
      isDemo: false,
      period,
      syncedAtIso: new Date().toISOString(),
      cached: false,
      reconnectUrl,
      missingScopes: [...TIKTOK_ANALYTICS_SCOPES],
      account: null,
      accountStats: null,
      summary: emptySummary(),
      highlights: emptyHighlights(),
      timeline: [],
      perVideoSeries: [],
      videos: [],
      snapshots: []
    };
  }

  const scopesFingerprint = (storedAccount.scopes || []).slice().sort().join(',');
  const cacheKey = `${userId}::${storedAccount.providerAccountId}::${scopesFingerprint}`;
  const nowMs = Date.now();
  const cachedEntry =
    !forceRefresh && !rawAnalyticsCache.get(cacheKey)?.missingScopes.length
      ? rawAnalyticsCache.get(cacheKey)
      : undefined;

  let rawResult: RawCachedTikTokFetch;
  let wasCached = false;

  if (cachedEntry && nowMs - cachedEntry.fetchedAtMs < ANALYTICS_CACHE_TTL_MS) {
    rawResult = cachedEntry;
    wasCached = true;
  } else {
    try {
      const fresh = await withAutoRefresh(userId, 'tiktok', async ({ account, accessToken }) => {
        return fetchTikTokDisplayApiRaw(accessToken, account, fetchImpl);
      });

      rawResult = {
        fetchedAtMs: nowMs,
        syncedAtIso: new Date(nowMs).toISOString(),
        accountStats: fresh.accountStats,
        rawVideos: fresh.rawVideos,
        missingScopes: fresh.missingScopes
      };
      rawAnalyticsCache.set(cacheKey, rawResult);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Erro ao sincronizar métricas com a API do TikTok.';
      return {
        status: 'error',
        isDemo: false,
        period,
        syncedAtIso: new Date(nowMs).toISOString(),
        cached: false,
        reconnectUrl,
        missingScopes: [],
        errorMessage: message,
        account: publicAccount,
        accountStats: null,
        summary: emptySummary(),
        highlights: emptyHighlights(),
        timeline: [],
        perVideoSeries: [],
        videos: [],
        snapshots: []
      };
    }
  }

  const latestAccount = store.getAccount(userId, 'tiktok') || storedAccount;
  const latestPublicAccount = toPublicSocialAccount(latestAccount);

  // Se faltam permissões essenciais (ex.: video.list não autorizado e nenhum vídeo pôde ser lido)
  if (rawResult.missingScopes.includes('video.list')) {
    return {
      status: 'missing_scopes',
      isDemo: false,
      period,
      syncedAtIso: rawResult.syncedAtIso,
      cached: wasCached,
      reconnectUrl,
      missingScopes: rawResult.missingScopes,
      account: latestPublicAccount,
      accountStats: rawResult.accountStats,
      summary: emptySummary(),
      highlights: emptyHighlights(),
      timeline: [],
      perVideoSeries: [],
      videos: [],
      snapshots: []
    };
  }

  const normalizedVideos = normalizeRawVideos(rawResult.rawVideos, latestAccount.handle);
  const derived = computeDerivedAnalyticsForPeriod(normalizedVideos, period, nowMs);

  const snapshots = await persistAndLoadRealDailySnapshots({
    userId,
    providerAccountId: latestAccount.providerAccountId,
    accountStats: rawResult.accountStats,
    allVideos: normalizedVideos
  });

  return {
    status: 'ok',
    isDemo: false,
    period,
    syncedAtIso: rawResult.syncedAtIso,
    cached: wasCached,
    reconnectUrl,
    missingScopes: rawResult.missingScopes,
    account: latestPublicAccount,
    accountStats: rawResult.accountStats,
    summary: derived.summary,
    highlights: derived.highlights,
    timeline: derived.timeline,
    perVideoSeries: derived.perVideoSeries,
    videos: derived.videos,
    snapshots
  };
}

/**
 * Executa a coleta diária automática de snapshots reais do TikTok para todas as contas conectadas
 * no banco PostgreSQL que já possuem permissão de leitura da Display API v2.
 */
export async function runScheduledTikTokDailySnapshots(
  fetchImpl: typeof fetch = fetch
): Promise<{
  totalEligibleAccounts: number;
  syncedAccounts: number;
  failedAccounts: number;
}> {
  if (!isPostgresConfigured()) {
    return { totalEligibleAccounts: 0, syncedAccounts: 0, failedAccounts: 0 };
  }

  const { rows } = await dbQuery<{
    user_id: string;
    provider_account_id: string;
    scopes_json: string[];
  }>(
    `SELECT user_id, provider_account_id, scopes_json
       FROM social_accounts
      WHERE provider = 'tiktok'
      ORDER BY updated_at DESC`
  );

  const seenAccounts = new Set<string>();
  const eligibleUsers: string[] = [];

  for (const row of rows) {
    const scopes = Array.isArray(row.scopes_json) ? row.scopes_json : [];
    const hasDisplayScope =
      scopes.includes('video.list') || scopes.includes('user.info.stats');
    if (!hasDisplayScope || !row.user_id || !row.provider_account_id) continue;
    if (seenAccounts.has(row.provider_account_id)) continue;
    seenAccounts.add(row.provider_account_id);
    eligibleUsers.push(row.user_id);
  }

  const store = getSocialIntegrationsStore();
  let syncedAccounts = 0;
  let failedAccounts = 0;

  for (const userId of eligibleUsers) {
    try {
      await store.hydrateUser(null, userId);
      const res = await getTikTokAnalyticsForUser({
        userId,
        period: '30d',
        forceRefresh: true,
        demoMode: false,
        fetchImpl
      });
      if (res.status === 'ok') {
        syncedAccounts += 1;
      } else {
        failedAccounts += 1;
      }
    } catch {
      failedAccounts += 1;
    }
  }

  return {
    totalEligibleAccounts: eligibleUsers.length,
    syncedAccounts,
    failedAccounts
  };
}
