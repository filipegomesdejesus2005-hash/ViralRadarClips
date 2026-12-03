import { NextRequest, NextResponse } from 'next/server';
import {
  callTregEndpoint,
  isTregConfigured,
  resolveCustomerIdFromRequest,
  toPublicTregErrorResponse,
  TregClientError
} from '@/lib/treg';

type SocialPlatform = 'youtube' | 'tiktok' | 'instagram' | 'x';

interface ParsedTarget {
  platform: SocialPlatform;
  kind: 'video' | 'profile';
  url?: string;
  videoId?: string;
  shortcode?: string;
  username?: string;
}

export interface CompetitorComment {
  author: string;
  text: string;
  likes: number;
}

export interface CompetitorInsightsResponse {
  ok: true;
  configured: true;
  platform: SocialPlatform;
  kind: 'video' | 'profile';
  title: string;
  author: string;
  avatar?: string;
  referenceUrl?: string;
  metrics: {
    views?: number;
    likes?: number;
    comments?: number;
    followers?: number;
    shares?: number;
  };
  topComments: CompetitorComment[];
  suggestedHooks: string[];
  suggestedTitles: string[];
}

function parseTarget(rawInput: string, hint?: string): ParsedTarget | null {
  const input = rawInput.trim();
  if (!input) return null;

  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      const host = u.hostname.toLowerCase();

      if (host.includes('youtube.com') || host.includes('youtu.be')) {
        let videoId = u.searchParams.get('v') || '';
        if (!videoId && host.includes('youtu.be')) {
          videoId = u.pathname.replace(/^\//, '').split('/')[0] || '';
        }
        if (!videoId && u.pathname.includes('/shorts/')) {
          videoId = u.pathname.split('/shorts/')[1]?.split('/')[0] || '';
        }
        if (videoId) {
          return { platform: 'youtube', kind: 'video', url: input, videoId };
        }
        const handleMatch = u.pathname.match(/\/@([^/]+)/);
        const channelMatch = u.pathname.match(/\/channel\/([^/]+)/);
        return {
          platform: 'youtube',
          kind: 'profile',
          url: input,
          username: handleMatch?.[1] || channelMatch?.[1] || ''
        };
      }

      if (host.includes('tiktok.com')) {
        const videoMatch = u.pathname.match(/\/video\/(\d+)/);
        if (videoMatch) {
          return { platform: 'tiktok', kind: 'video', url: input, videoId: videoMatch[1] };
        }
        const userMatch = u.pathname.match(/\/@([^/]+)/);
        return {
          platform: 'tiktok',
          kind: 'profile',
          url: input,
          username: userMatch?.[1] || ''
        };
      }

      if (host.includes('instagram.com')) {
        const postMatch = u.pathname.match(/\/(p|reel|reels)\/([^/]+)/);
        if (postMatch) {
          return { platform: 'instagram', kind: 'video', url: input, shortcode: postMatch[2] };
        }
        const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
        return { platform: 'instagram', kind: 'profile', url: input, username: seg || '' };
      }

      if (host.includes('x.com') || host.includes('twitter.com')) {
        if (u.pathname.includes('/status/')) {
          return { platform: 'x', kind: 'video', url: input };
        }
        const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
        return { platform: 'x', kind: 'profile', url: input, username: seg || '' };
      }
    } catch {
      return null;
    }
  }

  const cleanedHandle = input.replace(/^@+/, '').split('/')[0];
  if (!cleanedHandle) return null;

  const platform: SocialPlatform =
    hint === 'youtube' || hint === 'tiktok' || hint === 'instagram' || hint === 'x'
      ? hint
      : 'tiktok';

  return {
    platform,
    kind: 'profile',
    username: cleanedHandle
  };
}

function unwrapOutput(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  if (obj.output && typeof obj.output === 'object' && !Array.isArray(obj.output)) {
    return obj.output as Record<string, unknown>;
  }
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

function toNum(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function extractComments(raw: unknown): CompetitorComment[] {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = unwrapOutput(raw);
  const candidates = [
    out.comments,
    out.items,
    obj.comments,
    Array.isArray(obj.output) ? obj.output : null
  ];
  const arr = candidates.find((c) => Array.isArray(c)) as Record<string, unknown>[] | undefined;
  if (!arr) return [];

  return arr
    .filter((c) => c && typeof c === 'object')
    .map((c) => {
      const userObj = (c.user && typeof c.user === 'object' ? c.user : {}) as Record<string, unknown>;
      const text = String(c.text ?? c.content ?? c.body ?? c.comment ?? '').trim();
      const author = String(
        c.author ?? c.author_name ?? c.username ?? userObj.unique_id ?? userObj.nickname ?? 'Espectador'
      );
      const likes = Number(c.likes ?? c.like_count ?? c.digg_count ?? 0) || 0;
      return { author, text, likes };
    })
    .filter((c) => c.text.length > 0)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 8);
}

function generateHooksAndTitles(
  title: string,
  author: string,
  comments: CompetitorComment[]
): { suggestedHooks: string[]; suggestedTitles: string[] } {
  const topic = title.slice(0, 58) || `conteúdo de ${author}`;
  const topCommentSnippet = comments[0]?.text.slice(0, 60);

  const suggestedHooks = [
    `Espere até os 3 segundos finais — quase ninguém percebeu o que ${author} fez aqui...`,
    topCommentSnippet
      ? `Todo mundo nos comentários está falando: "${topCommentSnippet}" — olha o momento exato!`
      : `Por que esse trecho de ${author} explodiu em views em poucas horas?`,
    `Corte seco no clímax: "${topic}" — qual seria a sua reação ao vivo?`,
    `Se você piscar nos primeiros 2 segundos, perde o melhor detalhe desse clipe.`
  ];

  const suggestedTitles = [
    `${author} QUEBROU A LIVE com isso 😱 (${topic})`,
    `O momento exato que fez o chat perder a cabeça | ${author}`,
    `NINGUÉM esperava essa reação de ${author} no final...`,
    `Por que todo mundo está comentando esse clipe? #shorts #viral`
  ];

  return { suggestedHooks, suggestedTitles };
}

export async function POST(req: NextRequest) {
  if (!isTregConfigured()) {
    return NextResponse.json({
      ok: false,
      configured: false,
      errorCode: 'TREG_NOT_CONFIGURED',
      error:
        'Configure TREG_TOKEN no servidor para ativar o Espião de Concorrentes e Gerador de Hooks.'
    });
  }

  let body: { target?: string; platform?: string };
  try {
    body = (await req.json()) as { target?: string; platform?: string };
  } catch {
    return NextResponse.json(
      { ok: false, configured: true, errorCode: 'INVALID_INPUT', error: 'Payload JSON inválido.' },
      { status: 400 }
    );
  }

  const parsed = parseTarget(String(body.target || ''), body.platform);
  if (!parsed) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        errorCode: 'INVALID_INPUT',
        error: 'Informe uma URL válida (YouTube, TikTok, Instagram ou X) ou um @handle de criador.'
      },
      { status: 400 }
    );
  }

  const customerId = resolveCustomerIdFromRequest(req);

  try {
    let detailData: Record<string, unknown> = {};
    let topComments: CompetitorComment[] = [];

    if (parsed.platform === 'youtube') {
      if (parsed.kind === 'video') {
        const payload = parsed.videoId ? { video_id: parsed.videoId } : { url: parsed.url };
        const [detailRes, commentsRes] = await Promise.allSettled([
          callTregEndpoint({
            endpointId: 'treg.youtube.video.detail',
            method: 'POST',
            body: payload,
            customerId,
            feature: 'insights_youtube_video',
            maxCost: '0.05'
          }),
          callTregEndpoint({
            endpointId: 'treg.youtube.video.comments',
            method: 'POST',
            body: payload,
            customerId,
            feature: 'insights_youtube_comments',
            maxCost: '0.05'
          })
        ]);
        if (detailRes.status === 'rejected' && detailRes.reason instanceof TregClientError) {
          throw detailRes.reason;
        }
        if (detailRes.status === 'fulfilled') detailData = unwrapOutput(detailRes.value.data);
        if (commentsRes.status === 'fulfilled') topComments = extractComments(commentsRes.value.data);
      } else {
        const res = await callTregEndpoint({
          endpointId: 'treg.youtube.channel.profile',
          method: 'POST',
          body: { channel_id: parsed.username },
          customerId,
          feature: 'insights_youtube_profile',
          maxCost: '0.05'
        });
        detailData = unwrapOutput(res.data);
      }
    } else if (parsed.platform === 'tiktok') {
      if (parsed.kind === 'video') {
        const payload = parsed.videoId ? { video_id: parsed.videoId } : { url: parsed.url };
        const [detailRes, commentsRes] = await Promise.allSettled([
          callTregEndpoint({
            endpointId: 'treg.tiktok.video.detail',
            method: 'POST',
            body: payload,
            customerId,
            feature: 'insights_tiktok_video',
            maxCost: '0.05'
          }),
          callTregEndpoint({
            endpointId: 'treg.tiktok.video.comments',
            method: 'POST',
            body: { ...payload, limit: 15 },
            customerId,
            feature: 'insights_tiktok_comments',
            maxCost: '0.05'
          })
        ]);
        if (detailRes.status === 'rejected' && detailRes.reason instanceof TregClientError) {
          throw detailRes.reason;
        }
        if (detailRes.status === 'fulfilled') detailData = unwrapOutput(detailRes.value.data);
        if (commentsRes.status === 'fulfilled') topComments = extractComments(commentsRes.value.data);
      } else {
        const res = await callTregEndpoint({
          endpointId: 'treg.tiktok.user.profile',
          method: 'POST',
          body: { username: parsed.username },
          customerId,
          feature: 'insights_tiktok_profile',
          maxCost: '0.05'
        });
        detailData = unwrapOutput(res.data);
      }
    } else if (parsed.platform === 'instagram') {
      if (parsed.kind === 'video') {
        const payload = parsed.shortcode ? { shortcode: parsed.shortcode } : { url: parsed.url };
        const [detailRes, commentsRes] = await Promise.allSettled([
          callTregEndpoint({
            endpointId: 'treg.instagram.post.detail',
            method: 'POST',
            body: payload,
            customerId,
            feature: 'insights_instagram_post',
            maxCost: '0.05'
          }),
          callTregEndpoint({
            endpointId: 'treg.instagram.post.comments',
            method: 'POST',
            body: payload,
            customerId,
            feature: 'insights_instagram_comments',
            maxCost: '0.05'
          })
        ]);
        if (detailRes.status === 'rejected' && detailRes.reason instanceof TregClientError) {
          throw detailRes.reason;
        }
        if (detailRes.status === 'fulfilled') detailData = unwrapOutput(detailRes.value.data);
        if (commentsRes.status === 'fulfilled') topComments = extractComments(commentsRes.value.data);
      } else {
        const res = await callTregEndpoint({
          endpointId: 'treg.instagram.user.profile',
          method: 'POST',
          body: { username: parsed.username },
          customerId,
          feature: 'insights_instagram_profile',
          maxCost: '0.05'
        });
        detailData = unwrapOutput(res.data);
      }
    } else {
      if (parsed.kind === 'video' && parsed.url) {
        const res = await callTregEndpoint({
          endpointId: 'scrapecreators.x.v1-twitter-tweet',
          method: 'GET',
          query: { url: parsed.url, trim: false },
          customerId,
          feature: 'insights_x_tweet',
          maxCost: '0.05'
        });
        detailData = unwrapOutput(res.data);
      } else {
        const res = await callTregEndpoint({
          endpointId: 'treg.x.user.profile',
          method: 'POST',
          body: { username: parsed.username },
          customerId,
          feature: 'insights_x_profile',
          maxCost: '0.05'
        });
        detailData = unwrapOutput(res.data);
      }
    }

    const authorObj = (
      detailData.author && typeof detailData.author === 'object' ? detailData.author : {}
    ) as Record<string, unknown>;
    const statsObj = (
      detailData.stats && typeof detailData.stats === 'object' ? detailData.stats : {}
    ) as Record<string, unknown>;

    const author = String(
      detailData.channel_name ??
        detailData.author_name ??
        detailData.full_name ??
        detailData.username ??
        authorObj.nickname ??
        authorObj.unique_id ??
        parsed.username ??
        'Criador'
    );

    const title = String(
      detailData.title ??
        detailData.caption ??
        detailData.description ??
        detailData.bio ??
        detailData.text ??
        `Análise de ${author}`
    ).slice(0, 180);

    const metrics = {
      views: toNum(detailData.views ?? detailData.view_count ?? detailData.play_count ?? statsObj.playCount),
      likes: toNum(detailData.likes ?? detailData.like_count ?? detailData.digg_count ?? statsObj.diggCount),
      comments: toNum(detailData.comments_count ?? detailData.comment_count ?? statsObj.commentCount ?? topComments.length),
      followers: toNum(detailData.followers ?? detailData.follower_count ?? detailData.subscribers ?? statsObj.followerCount),
      shares: toNum(detailData.shares ?? detailData.share_count ?? statsObj.shareCount)
    };

    const { suggestedHooks, suggestedTitles } = generateHooksAndTitles(title, author, topComments);

    const response: CompetitorInsightsResponse = {
      ok: true,
      configured: true,
      platform: parsed.platform,
      kind: parsed.kind,
      title,
      author,
      avatar: typeof detailData.avatar === 'string'
        ? detailData.avatar
        : typeof detailData.profile_pic_url === 'string'
          ? detailData.profile_pic_url
          : undefined,
      referenceUrl: parsed.url,
      metrics,
      topComments,
      suggestedHooks,
      suggestedTitles
    };

    return NextResponse.json(response);
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
