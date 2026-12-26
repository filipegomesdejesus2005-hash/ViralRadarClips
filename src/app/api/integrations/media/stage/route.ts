import { Readable } from 'stream';
import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicMediaBaseUrl,
  stageVideoFromStream,
  stageVideoFromUrl
} from '@/lib/integrations/mediaPipeline';
import { getAppBaseUrl, getAuthenticatedUser } from '@/lib/integrations/session';
import type { VerticalCropConfig } from '@/lib/integrations/types';
import { checkRateLimit } from '@/lib/rateLimit';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ensurePeriodicFiveMinuteCleanup } =
  require('@/../services/blobStorageManager') as {
    ensurePeriodicFiveMinuteCleanup: () => void;
  };

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  ensurePeriodicFiveMinuteCleanup();

  const rl = checkRateLimit(req, 'media-stage', 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Muitas requisições seguidas deste IP. Aguarde ${rl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const baseUrl = getAppBaseUrl(req);
  const publicBaseUrl = getPublicMediaBaseUrl(baseUrl);
  const contentType = req.headers.get('content-type') || '';

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('video');
      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: 'Arquivo de vídeo ausente no campo "video".' },
          { status: 400 }
        );
      }

      const nodeStream = Readable.fromWeb(
        file.stream() as unknown as import('stream/web').ReadableStream
      );
      const staged = await stageVideoFromStream({
        userId: user.userId,
        stream: nodeStream,
        originalName: file.name || 'clip.mp4',
        mimeType: file.type || 'video/mp4',
        publicBaseUrl
      });

      return NextResponse.json({
        media: {
          id: staged.id,
          mimeType: staged.mimeType,
          sizeBytes: staged.sizeBytes,
          durationSeconds: staged.durationSeconds,
          width: staged.width,
          height: staged.height,
          publicUrl: staged.publicUrl,
          watermarked: Boolean(staged.watermarked),
          expiresAt: staged.expiresAt
        }
      });
    }

    const body = (await req.json().catch(() => ({}))) as {
      blobUrl?: string;
      videoUrl?: string;
      cropConfig?: VerticalCropConfig | null;
    };
    const rawUrl = (body.blobUrl || body.videoUrl)?.trim();
    if (!rawUrl) {
      return NextResponse.json(
        { error: 'Informe um arquivo de vídeo, "blobUrl" ou "videoUrl" válida.' },
        { status: 400 }
      );
    }

    const resolvedUrl = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
    const staged = await stageVideoFromUrl({
      userId: user.userId,
      videoUrl: resolvedUrl,
      cookieHeader: req.headers.get('cookie') || undefined,
      publicBaseUrl,
      cropConfig: body.cropConfig || null
    });

    metric('social.media_stage', 1, { outcome: 'success', source: 'url' });
    return NextResponse.json({
      media: {
        id: staged.id,
        mimeType: staged.mimeType,
        sizeBytes: staged.sizeBytes,
        durationSeconds: staged.durationSeconds,
        width: staged.width,
        height: staged.height,
        publicUrl: staged.publicUrl,
        watermarked: Boolean(staged.watermarked),
        expiresAt: staged.expiresAt
      }
    });
  } catch (err) {
    metric('social.media_stage', 1, { outcome: 'error', source: 'any' });
    const message =
      err instanceof Error ? err.message : 'Falha ao preparar mídia para publicação.';
    return NextResponse.json({ error: message }, { status: 400 });
  } finally {
    metric('social.media_stage_duration_ms', performance.now() - startedAt);
  }
}
