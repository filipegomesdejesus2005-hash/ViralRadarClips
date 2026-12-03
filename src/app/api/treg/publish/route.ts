import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  callTregEndpoint,
  isTregConfigured,
  resolveCustomerIdFromRequest,
  resolvePublishCustomerId,
  toPublicTregErrorResponse,
  TregClientError
} from '@/lib/treg';
import { getPublicBaseUrl, stageVideoBuffer } from '@/lib/tregMediaStaging';

interface PostizChannelRaw {
  id?: string;
  name?: string;
  identifier?: string;
  picture?: string;
  disabled?: boolean;
  profile?: string;
}

export interface PublishChannelItem {
  id: string;
  name: string;
  identifier: string;
  picture: string;
  disabled: boolean;
}

interface PublishRequestBody {
  clipId?: string;
  platform?: string;
  mediaUrl?: string;
  title?: string;
  caption?: string;
  hashtags?: string[];
  publishType?: 'now' | 'schedule' | 'draft';
  scheduleDate?: string;
  idempotencyKey?: string;
  channels?: Array<{ id: string; identifier: string }>;
}

function normalizePostizChannels(raw: unknown): PublishChannelItem[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).integrations)
      ? ((raw as Record<string, unknown>).integrations as unknown[])
      : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).data)
        ? ((raw as Record<string, unknown>).data as unknown[])
        : [];

  return list
    .filter((item): item is PostizChannelRaw => Boolean(item && typeof item === 'object'))
    .filter((ch) => Boolean(ch.id && ch.identifier))
    .map((ch) => ({
      id: String(ch.id),
      name: String(ch.name || ch.profile || ch.identifier),
      identifier: String(ch.identifier),
      picture: String(ch.picture || ''),
      disabled: Boolean(ch.disabled)
    }));
}

export async function GET(req: NextRequest) {
  if (!isTregConfigured()) {
    return NextResponse.json({
      ok: false,
      configured: false,
      errorCode: 'TREG_NOT_CONFIGURED',
      error:
        'Configure TREG_TOKEN e conecte sua conta Postiz no treg.to para publicar clipes diretamente nas redes sociais.',
      channels: []
    });
  }

  const customerId = resolveCustomerIdFromRequest(req);

  try {
    const res = await callTregEndpoint({
      endpointId: 'postiz.postiz.channels.list',
      method: 'GET',
      customerId,
      feature: 'publish_channels_list',
      maxCost: '0.05'
    });

    const channels = normalizePostizChannels(res.data);
    return NextResponse.json({
      ok: true,
      configured: true,
      channels,
      callId: res.audit.callId
    });
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json({ ...mapped.body, channels: [] }, { status: mapped.status });
  }
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    return handleTikTokMultipartPublish(req);
  }
  return handleJsonPublish(req);
}

// ==========================================================================
// Envio Direto para o TikTok (multipart/form-data) via treg.to -> Postiz
// ==========================================================================

const TIKTOK_SETUP_MESSAGE =
  'Configure TREG_TOKEN no .env e conecte sua conta TikTok no painel do treg.to (Postiz OAuth) para publicar ao vivo.';

const PRIVACY_MAP: Record<string, string> = {
  PUBLIC: 'PUBLIC_TO_EVERYONE',
  FRIENDS: 'MUTUAL_FOLLOW_FRIENDS',
  PRIVATE: 'SELF_ONLY'
};

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

// Relative URLs the server may resolve itself (never arbitrary hosts -> no SSRF)
const ALLOWED_LOCAL_VIDEO_PREFIXES = ['/api/download-mp4/', '/api/stream-mp4/'];

function resolveTikTokEndpointId(): string {
  const configured = process.env.TREG_TIKTOK_ENDPOINT?.trim();
  // `postiz.posts.create` is not a catalog id (treg.to answers 404 "did you mean
  // postiz.postiz.post.create"), so it is normalized to the real id.
  if (!configured || configured === 'postiz.posts.create') {
    return 'postiz.postiz.post.create';
  }
  return configured;
}

function needsSetup(message: string) {
  return NextResponse.json({ ok: false, needsSetup: true, message, error: message });
}

function failure(message: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, needsSetup: false, message, error: message, ...extra }, { status });
}

function findPostUrl(payload: unknown, depth = 0): string | null {
  if (!payload || depth > 4) return null;
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const found = findPostUrl(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    for (const key of ['releaseURL', 'releaseUrl', 'postUrl', 'post_url', 'url', 'share_url']) {
      const val = obj[key];
      if (typeof val === 'string' && /^https?:\/\//.test(val)) return val;
    }
    for (const val of Object.values(obj)) {
      const found = findPostUrl(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Resolves the video into a public HTTPS URL that Postiz can ingest:
 *  - absolute https URL -> used as-is
 *  - allowed local route (/api/download-mp4/...) -> follows a redirect to the public CDN
 *    (Twitch) or downloads the bytes and stages them (Kick)
 *  - uploaded Blob -> staged and exposed at PUBLIC_BASE_URL
 */
async function resolvePublicVideoUrl(
  req: NextRequest,
  video: File | null,
  videoUrl: string
): Promise<{ url: string } | { setupMessage: string } | { error: string }> {
  const stageBuffer = async (buffer: Buffer, mime: string) => {
    const base = getPublicBaseUrl();
    if (!base) {
      return {
        setupMessage:
          'Para enviar o vídeo renderizado no editor, defina PUBLIC_BASE_URL (https) no .env apontando para este servidor — o Postiz só importa mídia de uma URL HTTPS pública.'
      };
    }
    if (buffer.length > MAX_VIDEO_BYTES) {
      return { error: 'O vídeo excede o limite de 500 MB.' };
    }
    const fileName = await stageVideoBuffer(buffer, mime);
    return { url: `${base}/api/treg/media/${fileName}` };
  };

  if (video && video.size > 0) {
    const buffer = Buffer.from(await video.arrayBuffer());
    return stageBuffer(buffer, video.type || 'video/mp4');
  }

  if (!videoUrl) {
    return { error: 'Envie o arquivo de vídeo (video) ou uma videoUrl.' };
  }

  if (/^https:\/\//i.test(videoUrl)) {
    return { url: videoUrl };
  }

  if (!ALLOWED_LOCAL_VIDEO_PREFIXES.some((prefix) => videoUrl.startsWith(prefix))) {
    return { error: 'videoUrl inválida. Use uma URL https ou um clipe do Viral Radar.' };
  }

  const host = req.headers.get('host') || 'localhost:3000';
  const localUrl = `http://${host}${videoUrl}`;
  const localRes = await fetch(localUrl, {
    redirect: 'manual',
    headers: { cookie: req.headers.get('cookie') || '' }
  });

  const location = localRes.headers.get('location');
  if (localRes.status >= 300 && localRes.status < 400 && location && /^https:\/\//i.test(location)) {
    return { url: location };
  }

  if (!localRes.ok) {
    return { error: 'Não foi possível obter o arquivo de vídeo deste clipe.' };
  }

  const buffer = Buffer.from(await localRes.arrayBuffer());
  return stageBuffer(buffer, localRes.headers.get('content-type') || 'video/mp4');
}

async function handleTikTokMultipartPublish(req: NextRequest) {
  if (!isTregConfigured()) {
    return needsSetup(TIKTOK_SETUP_MESSAGE);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return failure('Formulário multipart inválido.');
  }

  const videoEntry = form.get('video');
  const video = videoEntry instanceof File ? videoEntry : null;
  const videoUrl = String(form.get('videoUrl') || '').trim();
  const caption = String(form.get('caption') || '').trim();
  const hashtagsRaw = String(form.get('hashtags') || '').trim();
  const privacyRaw = String(form.get('privacy') || 'PUBLIC').toUpperCase();
  const channelIdOverride = String(form.get('channelId') || '').trim();
  const idempotencyKey =
    String(form.get('idempotencyKey') || '').trim() ||
    req.headers.get('idempotency-key') ||
    `tiktok_${crypto.randomUUID()}`;

  const privacyLevel = PRIVACY_MAP[privacyRaw];
  if (!privacyLevel) {
    return failure('privacy deve ser "PUBLIC", "FRIENDS" ou "PRIVATE".');
  }

  const hashtags = hashtagsRaw
    .split(/[\s,]+/)
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`));

  const content = [caption, hashtags.join(' ')].filter(Boolean).join('\n\n').trim();
  if (!content) {
    return failure('Informe uma legenda ou hashtags.');
  }
  if (content.length > 2200) {
    return failure('Legenda + hashtags excedem o limite de 2200 caracteres do TikTok.');
  }

  const customerId = resolvePublishCustomerId(req);

  try {
    // 1) TikTok channel connected in Postiz (OAuth done on treg.to)
    const channelsRes = await callTregEndpoint({
      endpointId: 'postiz.postiz.channels.list',
      method: 'GET',
      customerId,
      feature: 'tiktok_publish',
      maxCost: '0.15'
    });
    const channels = normalizePostizChannels(channelsRes.data);
    const tiktokChannel = channelIdOverride
      ? channels.find((ch) => ch.id === channelIdOverride && !ch.disabled)
      : channels.find((ch) => ch.identifier.toLowerCase().includes('tiktok') && !ch.disabled);

    if (!tiktokChannel) {
      return needsSetup(
        'Nenhuma conta TikTok ativa no seu workspace Postiz. Conecte o TikTok no painel do treg.to (Postiz OAuth) e tente novamente.'
      );
    }

    // 2) Public video URL
    const resolved = await resolvePublicVideoUrl(req, video, videoUrl);
    if ('setupMessage' in resolved) return needsSetup(resolved.setupMessage);
    if ('error' in resolved) return failure(resolved.error);

    // 3) Import the video into the Postiz media library (adjust -> 1080p H.264 MP4)
    const uploadRes = await callTregEndpoint<{ id?: string; path?: string }>({
      endpointId: 'postiz.postiz.media.upload',
      method: 'POST',
      body: { url: resolved.url, adjust: true },
      customerId,
      feature: 'tiktok_publish',
      maxCost: '0.15',
      idempotencyKey: `${idempotencyKey}:upload`
    });

    if (!uploadRes.data?.id || !uploadRes.data?.path) {
      return failure('O Postiz não retornou a mídia importada. Tente novamente.', 502, {
        callId: uploadRes.audit.callId
      });
    }

    // 4) Publish now on TikTok
    const publishRes = await callTregEndpoint({
      endpointId: resolveTikTokEndpointId(),
      method: 'POST',
      body: {
        type: 'now',
        date: new Date().toISOString(),
        shortLink: false,
        tags: [],
        posts: [
          {
            integration: { id: tiktokChannel.id },
            value: [
              {
                content,
                image: [{ id: uploadRes.data.id, path: uploadRes.data.path }]
              }
            ],
            settings: {
              __type: tiktokChannel.identifier,
              privacy_level: privacyLevel,
              duet: false,
              stitch: false,
              comment: true,
              autoAddMusic: 'no',
              brand_content_toggle: false,
              brand_organic_toggle: false,
              content_posting_method: 'DIRECT_POST'
            }
          }
        ]
      },
      customerId,
      feature: 'tiktok_publish',
      maxCost: '0.15',
      idempotencyKey
    });

    return NextResponse.json({
      ok: true,
      postUrl: findPostUrl(publishRes.data),
      callId: publishRes.audit.callId,
      channel: tiktokChannel.name,
      idempotencyKey
    });
  } catch (err) {
    if (err instanceof TregClientError && err.code === 'TREG_NOT_CONFIGURED') {
      return needsSetup(TIKTOK_SETUP_MESSAGE);
    }
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json(
      { ...mapped.body, needsSetup: false, message: mapped.body.error },
      { status: mapped.status }
    );
  }
}

// ==========================================================================
// Publicação multi-rede (JSON) usada pelo DirectPublishModal — inalterada
// ==========================================================================

async function handleJsonPublish(req: NextRequest) {
  if (!isTregConfigured()) {
    return NextResponse.json({
      ok: false,
      configured: false,
      errorCode: 'TREG_NOT_CONFIGURED',
      error:
        'Integração treg.to não configurada no servidor. Você pode continuar usando o download 9:16 normalmente.'
    });
  }

  let body: PublishRequestBody;
  try {
    body = (await req.json()) as PublishRequestBody;
  } catch {
    return NextResponse.json(
      { ok: false, configured: true, errorCode: 'INVALID_INPUT', error: 'Payload JSON inválido.' },
      { status: 400 }
    );
  }

  const caption = String(body.caption || '').trim();
  const title = String(body.title || '').trim();
  const hashtags = Array.isArray(body.hashtags)
    ? body.hashtags
        .map((h) => String(h).trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
    : [];

  const channels = Array.isArray(body.channels)
    ? body.channels.filter((c) => c && typeof c.id === 'string' && typeof c.identifier === 'string')
    : [];

  const publishType =
    body.publishType === 'schedule' || body.publishType === 'draft' ? body.publishType : 'now';

  if (publishType !== 'draft' && channels.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        errorCode: 'INVALID_INPUT',
        error: 'Selecione ao menos uma rede conectada para publicar.'
      },
      { status: 400 }
    );
  }

  if (!caption && !title) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        errorCode: 'INVALID_INPUT',
        error: 'Informe um título ou legenda para a publicação.'
      },
      { status: 400 }
    );
  }

  const customerId = resolveCustomerIdFromRequest(req);
  const idempotencyKey =
    req.headers.get('idempotency-key') ||
    body.idempotencyKey ||
    `pub_${body.clipId || 'clip'}_${crypto.randomUUID()}`;

  const fullContent = [title, caption, hashtags.join(' ')].filter(Boolean).join('\n\n').trim();
  const scheduleIso =
    publishType === 'schedule' && body.scheduleDate
      ? new Date(body.scheduleDate).toISOString()
      : new Date().toISOString();

  try {
    let uploadedMedia: Array<{ id: string; path: string }> = [];

    if (body.mediaUrl && /^https:\/\//i.test(body.mediaUrl)) {
      const uploadRes = await callTregEndpoint<{ id?: string; path?: string }>({
        endpointId: 'postiz.postiz.media.upload',
        method: 'POST',
        body: {
          url: body.mediaUrl,
          adjust: true
        },
        customerId,
        feature: 'publish_media_upload',
        maxCost: '0.15',
        idempotencyKey: `${idempotencyKey}:upload`
      });

      if (uploadRes.data?.id && uploadRes.data?.path) {
        uploadedMedia = [{ id: uploadRes.data.id, path: uploadRes.data.path }];
      }
    }

    const postizPayload = {
      type: publishType,
      date: scheduleIso,
      shortLink: false,
      tags: [],
      posts: channels.map((ch) => ({
        integration: { id: ch.id },
        value: [
          {
            content: fullContent,
            image: uploadedMedia
          }
        ],
        settings: {
          __type: ch.identifier,
          ...(title && ch.identifier.includes('youtube') ? { title } : {})
        }
      }))
    };

    const publishRes = await callTregEndpoint({
      endpointId: 'postiz.postiz.post.create',
      method: 'POST',
      body: postizPayload,
      customerId,
      feature: 'publish_direct_clip',
      maxCost: '0.15',
      idempotencyKey
    });

    return NextResponse.json({
      ok: true,
      configured: true,
      publishType,
      channelsCount: channels.length,
      idempotencyKey,
      callId: publishRes.audit.callId,
      result: publishRes.data
    });
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
