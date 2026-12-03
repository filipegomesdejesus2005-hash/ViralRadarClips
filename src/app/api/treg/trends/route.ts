import { NextRequest, NextResponse } from 'next/server';
import {
  callTregEndpoint,
  isTregConfigured,
  resolveCustomerIdFromRequest,
  toPublicTregErrorResponse,
  TregClientError,
  tregServerCache
} from '@/lib/treg';

export const revalidate = 3600;

const ONE_HOUR_MS = 3600 * 1000;

const ALLOWED_INDUSTRIES = new Set([
  'games',
  'news_entertainment',
  'tech_electronics',
  'sports_outdoor',
  'education',
  'food_beverage',
  'beauty_personal_care',
  'travel'
]);

export interface ViralTrendItem {
  id: string;
  platform: 'tiktok_audio' | 'tiktok_hashtag' | 'youtube_shorts' | 'x';
  title: string;
  subtitle: string;
  metricLabel: string;
  metricValue: string;
  referenceUrl: string;
  hookIdea: string;
  rank: number;
}

function asArray(val: unknown): Record<string, unknown>[] {
  if (Array.isArray(val)) {
    return val.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  return [];
}

function formatCompact(num: unknown): string {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return 'Em alta';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function extractTikTokMusic(raw: unknown): ViralTrendItem[] {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const data = (root.data && typeof root.data === 'object' ? root.data : root) as Record<
    string,
    unknown
  >;
  const list = asArray(
    data.music_list ?? data.chart_list ?? data.items ?? data.list ?? root.output
  );

  return list.slice(0, 10).map((item, idx) => {
    const music = (item.music_info ?? item.music ?? item) as Record<string, unknown>;
    const title = String(music.title ?? item.title ?? `Áudio Viral #${idx + 1}`);
    const author = String(music.author ?? music.owner_nickname ?? 'Criador TikTok');
    const musicId = String(music.id_str ?? music.id ?? `audio-${idx}`);
    const heat = music.user_count ?? item.heat ?? item.video_count ?? item.score;
    return {
      id: `tt-audio-${musicId}`,
      platform: 'tiktok_audio',
      title,
      subtitle: `Áudio por ${author}`,
      metricLabel: 'Uso / Tendência',
      metricValue: formatCompact(heat),
      referenceUrl: `https://www.tiktok.com/music/${encodeURIComponent(title.toLowerCase().replace(/\s+/g, '-'))}-${musicId}`,
      hookIdea: `Use o áudio "${title}" nos primeiros 3s com legenda: "Ninguém estava preparado para essa reação ao vivo..."`,
      rank: idx + 1
    };
  });
}

function extractTikTokHashtags(raw: unknown, region: string): ViralTrendItem[] {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const output = (root.output && typeof root.output === 'object' ? root.output : root) as Record<
    string,
    unknown
  >;
  const list = asArray(
    Array.isArray(root.output)
      ? root.output
      : output.hashtags ?? output.items ?? output.data ?? root.data
  );

  return list.slice(0, 10).map((item, idx) => {
    const rawName = String(item.hashtag_name ?? item.name ?? item.hashtag ?? `trend${idx + 1}`);
    const tag = rawName.startsWith('#') ? rawName : `#${rawName}`;
    const views = item.video_views ?? item.views ?? item.publish_cnt ?? item.rank_diff;
    return {
      id: `tt-tag-${region}-${idx}-${tag}`,
      platform: 'tiktok_hashtag',
      title: tag,
      subtitle: `Hashtag em alta (${region})`,
      metricLabel: 'Alcance 7d',
      metricValue: formatCompact(views),
      referenceUrl: `https://www.tiktok.com/tag/${encodeURIComponent(tag.replace(/^#/, ''))}`,
      hookIdea: `Abra o clipe com "O momento mais insano de ${tag} hoje na live" + corte seco aos 2s.`,
      rank: idx + 1
    };
  });
}

function extractYouTubeShorts(raw: unknown): ViralTrendItem[] {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const output = (root.output && typeof root.output === 'object' ? root.output : root) as Record<
    string,
    unknown
  >;
  const list = asArray(
    Array.isArray(root.output)
      ? root.output
      : output.shorts ?? output.videos ?? output.items ?? root.data
  );

  return list.slice(0, 10).map((item, idx) => {
    const title = String(item.title ?? `Short Viral #${idx + 1}`);
    const channel = String(item.channel ?? item.channel_name ?? item.author ?? 'YouTube Shorts');
    const videoId = String(item.video_id ?? item.id ?? '');
    const url = String(
      item.url ?? (videoId ? `https://www.youtube.com/shorts/${videoId}` : 'https://www.youtube.com/shorts')
    );
    const views = item.views ?? item.view_count ?? item.likes;
    return {
      id: `yt-short-${videoId || idx}`,
      platform: 'youtube_shorts',
      title,
      subtitle: `Canal: ${channel}`,
      metricLabel: 'Visualizações',
      metricValue: formatCompact(views),
      referenceUrl: url,
      hookIdea: `Reaja a esse formato em alta no Shorts: "Você viu o que aconteceu quando ${title.slice(0, 48)}..."`,
      rank: idx + 1
    };
  });
}

function extractXTrends(raw: unknown, region: string): ViralTrendItem[] {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const output = (root.output && typeof root.output === 'object' ? root.output : root) as Record<
    string,
    unknown
  >;
  const list = asArray(
    Array.isArray(root.output)
      ? root.output
      : output.trends ?? output.items ?? output.data ?? root.data
  );

  return list.slice(0, 10).map((item, idx) => {
    const name = String(item.name ?? item.topic ?? item.query ?? `Trend #${idx + 1}`);
    const volume = item.tweet_volume ?? item.volume ?? item.posts_count ?? item.count;
    return {
      id: `x-trend-${region}-${idx}`,
      platform: 'x',
      title: name,
      subtitle: `Assunto do momento no X (${region})`,
      metricLabel: 'Volume',
      metricValue: formatCompact(volume),
      referenceUrl: `https://x.com/search?q=${encodeURIComponent(name)}`,
      hookIdea: `Conecte seu clipe ao assunto "${name}" no título e nos 3 primeiros segundos para surfar a busca.`,
      rank: idx + 1
    };
  });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const region = (searchParams.get('region') || 'BR').toUpperCase().slice(0, 2);
  const nicheRaw = (searchParams.get('niche') || '').trim().toLowerCase();
  const industry = ALLOWED_INDUSTRIES.has(nicheRaw) ? nicheRaw : undefined;
  const forceRefresh = searchParams.get('refresh') === '1';

  if (!isTregConfigured()) {
    return NextResponse.json({
      ok: false,
      configured: false,
      errorCode: 'TREG_NOT_CONFIGURED',
      error:
        'Configure TREG_TOKEN no servidor para ativar o Radar de Tendências e Áudios Virais em tempo real.',
      region,
      niche: industry || 'all',
      cached: false,
      items: []
    });
  }

  const cacheKey = `treg:trends:${region}:${industry || 'all'}`;
  if (!forceRefresh) {
    const cached = tregServerCache.get<{
      items: ViralTrendItem[];
      updatedAt: string;
      sources: Record<string, 'ok' | 'unavailable'>;
    }>(cacheKey);
    if (cached) {
      return NextResponse.json(
        {
          ok: true,
          configured: true,
          region,
          niche: industry || 'all',
          cached: true,
          updatedAt: cached.updatedAt,
          sources: cached.sources,
          items: cached.items
        },
        {
          headers: {
            'Cache-Control': 'private, max-age=300'
          }
        }
      );
    }
  }

  const customerId = resolveCustomerIdFromRequest(req);

  try {
    const hashtagBody: Record<string, unknown> = {
      region,
      period: 7,
      limit: 10
    };
    if (industry) {
      hashtagBody.industry = industry;
    }

    const [musicRes, hashtagsRes, shortsRes, xRes] = await Promise.allSettled([
      callTregEndpoint({
        endpointId: 'tikhub.x.tiktok-app-v3-fetch-music-chart-list',
        method: 'GET',
        query: { scene: 1, cursor: 0, count: 12 },
        customerId,
        feature: 'trends_tiktok_music',
        maxCost: '0.05'
      }),
      callTregEndpoint({
        endpointId: 'anyapi.tiktok.trending_hashtags',
        method: 'POST',
        body: hashtagBody,
        customerId,
        feature: 'trends_tiktok_hashtags',
        maxCost: '0.05'
      }),
      callTregEndpoint({
        endpointId: 'anyapi.youtube.trending_shorts',
        method: 'POST',
        body: {},
        customerId,
        feature: 'trends_youtube_shorts',
        maxCost: '0.05'
      }),
      callTregEndpoint({
        endpointId: 'anyapi.twitter.trends',
        method: 'POST',
        body: { location: region, limit: 12 },
        customerId,
        feature: 'trends_x',
        maxCost: '0.05'
      })
    ]);

    const settled = [musicRes, hashtagsRes, shortsRes, xRes];
    const quotaHit = settled.find(
      (r) => r.status === 'rejected' && r.reason instanceof TregClientError && r.reason.code === 'QUOTA_EXCEEDED'
    );
    if (quotaHit && quotaHit.status === 'rejected') {
      throw quotaHit.reason;
    }

    const items: ViralTrendItem[] = [
      ...(musicRes.status === 'fulfilled' ? extractTikTokMusic(musicRes.value.data) : []),
      ...(hashtagsRes.status === 'fulfilled'
        ? extractTikTokHashtags(hashtagsRes.value.data, region)
        : []),
      ...(shortsRes.status === 'fulfilled' ? extractYouTubeShorts(shortsRes.value.data) : []),
      ...(xRes.status === 'fulfilled' ? extractXTrends(xRes.value.data, region) : [])
    ];

    const sources: Record<string, 'ok' | 'unavailable'> = {
      tiktok_audio: musicRes.status === 'fulfilled' ? 'ok' : 'unavailable',
      tiktok_hashtag: hashtagsRes.status === 'fulfilled' ? 'ok' : 'unavailable',
      youtube_shorts: shortsRes.status === 'fulfilled' ? 'ok' : 'unavailable',
      x: xRes.status === 'fulfilled' ? 'ok' : 'unavailable'
    };

    if (items.length === 0) {
      const firstErr = settled.find((r) => r.status === 'rejected');
      if (firstErr && firstErr.status === 'rejected') {
        throw firstErr.reason;
      }
    }

    const updatedAt = new Date().toISOString();
    tregServerCache.set(cacheKey, { items, updatedAt, sources }, ONE_HOUR_MS);

    return NextResponse.json({
      ok: true,
      configured: true,
      region,
      niche: industry || 'all',
      cached: false,
      updatedAt,
      sources,
      items
    });
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
