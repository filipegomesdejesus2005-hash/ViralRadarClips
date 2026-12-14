import fs from 'fs';
import { Readable } from 'stream';
import { del } from '@vercel/blob';
import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicBaseUrl,
  InstagramApiError,
  publishInstagramReel,
  resolveInstagramSession
} from '@/lib/integrations/instagramUnified';
import {
  cleanupRemoteBlobIfTemporary,
  ensureVerticalShortMedia,
  stageVideoFromStream,
  stageVideoFromUrl
} from '@/lib/integrations/mediaPipeline';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import {
  isTransientPublishError,
  translatePublishError
} from '@/lib/integrations/publishService';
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

async function withInstagramRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!isTransientPublishError(msg)) throw err;
    await new Promise((resolve) => setTimeout(resolve, 2200));
    return await fn();
  }
}

function composeCaption(captionRaw: string, hashtagsRaw?: string): string {
  const base = (captionRaw || '').trim();
  const tags = (hashtagsRaw || '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`));
  if (!tags.length) return base.slice(0, 2200);
  const full = base ? `${base}\n\n${tags.join(' ')}` : tags.join(' ');
  return full.slice(0, 2200);
}

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  ensurePeriodicFiveMinuteCleanup();

  const rl = checkRateLimit(req, 'instagram-publish', 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Muitas publicações seguidas deste IP. Aguarde ${rl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const session = await resolveInstagramSession(req);

  if (!session || !session.accessToken || !session.igUserId) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Conta do Instagram não conectada. Clique em "Conectar Instagram" antes de publicar.'
      },
      { status: 401 }
    );
  }

  const user = getAuthenticatedUser(req);
  const ownerId = user?.userId || `instagram:${session.igUserId}`;
  const publicBaseUrl = getPublicBaseUrl(req);
  const contentType = req.headers.get('content-type') || '';

  let caption = '';
  let hashtags = '';
  let shareToFeed = true;
  let uploadedFile: File | null = null;
  let videoUrl = '';
  let cropConfig: VerticalCropConfig | null = null;

  try {
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const fileField = form.get('video') || form.get('file');
      if (fileField && typeof fileField !== 'string') {
        uploadedFile = fileField;
      }
      const urlField = form.get('videoUrl');
      if (typeof urlField === 'string') {
        videoUrl = urlField.trim();
      }
      const captionField = form.get('caption');
      if (typeof captionField === 'string') {
        caption = captionField;
      }
      const tagsField = form.get('hashtags');
      if (typeof tagsField === 'string') {
        hashtags = tagsField;
      }
      const shareField = form.get('shareToFeed');
      if (typeof shareField === 'string') {
        shareToFeed = shareField !== 'false' && shareField !== '0';
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        videoUrl?: string;
        caption?: string;
        hashtags?: string | string[];
        shareToFeed?: boolean;
        cropConfig?: VerticalCropConfig | null;
      };
      videoUrl = (body.videoUrl || '').trim();
      caption = body.caption || '';
      hashtags = Array.isArray(body.hashtags) ? body.hashtags.join(' ') : body.hashtags || '';
      shareToFeed = body.shareToFeed === false ? false : true;
      cropConfig = body.cropConfig || null;
    }

    const finalCaption = composeCaption(caption, hashtags);

    // Caminho 1: Arquivo/Blob enviado diretamente pelo cliente -> garante MP4 H.264/AAC e publica via Resumable Upload (`rupload.facebook.com`)
    if (uploadedFile) {
      const webStream = uploadedFile.stream();
      const nodeStream = Readable.fromWeb(
        webStream as unknown as import('stream/web').ReadableStream
      );
      const staged = await stageVideoFromStream({
        userId: ownerId,
        stream: nodeStream,
        originalName: uploadedFile.name || 'reel.mp4',
        mimeType: uploadedFile.type || 'video/mp4',
        publicBaseUrl
      });

      if (staged.durationSeconds != null) {
        if (staged.durationSeconds < 3) {
          throw new InstagramApiError(400, 'O Instagram Reels exige vídeos com no mínimo 3 segundos.');
        }
        if (staged.durationSeconds > 90) {
          throw new InstagramApiError(
            400,
            'O Instagram Reels via Graph API aceita vídeos com até 90 segundos.'
          );
        }
      }

      try {
        const mp4Buffer = fs.readFileSync(/* turbopackIgnore: true */ staged.filePath);
        const result = await withInstagramRetry(() =>
          publishInstagramReel({
            accessToken: session.accessToken,
            igUserId: session.igUserId,
            caption: finalCaption,
            shareToFeed,
            videoBuffer: mp4Buffer
          })
        );

        metric('instagram.reels_published', 1, {
          outcome: 'success',
          strategy: result.uploadStrategy
        });
        return NextResponse.json({
          ok: true,
          id: result.mediaId,
          mediaId: result.mediaId,
          creationId: result.creationId,
          permalink: result.permalink,
          uploadStrategy: result.uploadStrategy,
          username: session.igUsername
        });
      } finally {
        await cleanupRemoteBlobIfTemporary(staged.publicUrl);
        if (fs.existsSync(/* turbopackIgnore: true */ staged.filePath)) {
          try {
            fs.unlinkSync(/* turbopackIgnore: true */ staged.filePath);
          } catch {
            // ignore
          }
        }
      }
    }

    // Caminho 2: URL de vídeo (URL pública do Vercel Blob ou rota interna /api/stream)
    if (!videoUrl) {
      return NextResponse.json(
        { ok: false, error: 'Envie um arquivo de vídeo MP4 ou informe videoUrl.' },
        { status: 400 }
      );
    }

    const resolvedUrl = videoUrl.startsWith('/') ? `${publicBaseUrl}${videoUrl}` : videoUrl;
    const lowerUrl = resolvedUrl.toLowerCase();
    const isDirectPublicMp4 =
      !cropConfig &&
      resolvedUrl.startsWith('https://') &&
      !resolvedUrl.includes('localhost') &&
      !resolvedUrl.includes('127.0.0.1') &&
      !lowerUrl.endsWith('.webm') &&
      (resolvedUrl.includes('.blob.vercel-storage.com/') || lowerUrl.endsWith('.mp4'));

    if (isDirectPublicMp4) {
      try {
        const result = await withInstagramRetry(() =>
          publishInstagramReel({
            accessToken: session.accessToken,
            igUserId: session.igUserId,
            caption: finalCaption,
            shareToFeed,
            publicVideoUrl: resolvedUrl
          })
        );

        metric('instagram.reels_published', 1, {
          outcome: 'success',
          strategy: result.uploadStrategy
        });
        return NextResponse.json({
          ok: true,
          id: result.mediaId,
          mediaId: result.mediaId,
          creationId: result.creationId,
          permalink: result.permalink,
          uploadStrategy: result.uploadStrategy,
          username: session.igUsername
        });
      } finally {
        if (
          process.env.BLOB_READ_WRITE_TOKEN &&
          (resolvedUrl.includes('.blob.vercel-storage.com/instagram-uploads/') ||
            resolvedUrl.includes('.blob.vercel-storage.com/social-staged/'))
        ) {
          await del(resolvedUrl).catch(() => {});
        }
      }
    }

    // Caso seja WebM, rota local /api/stream ou localhost, converte/baixa para MP4 H.264/AAC e publica
    const stagedRaw = await stageVideoFromUrl({
      userId: ownerId,
      videoUrl: resolvedUrl,
      cookieHeader: req.headers.get('cookie') || undefined,
      publicBaseUrl,
      cropConfig
    });
    const staged = await ensureVerticalShortMedia(stagedRaw, {
      maxDurationSeconds: 89.5,
      syncPublicBlob: true
    });

    try {
      const hasHttpsStagedUrl =
        staged.publicUrl.startsWith('https://') &&
        !staged.publicUrl.includes('localhost') &&
        !staged.publicUrl.includes('127.0.0.1');

      const result = await withInstagramRetry(() =>
        publishInstagramReel({
          accessToken: session.accessToken,
          igUserId: session.igUserId,
          caption: finalCaption,
          shareToFeed,
          publicVideoUrl: hasHttpsStagedUrl ? staged.publicUrl : undefined,
          localFilePath: staged.filePath
        })
      );

      metric('instagram.reels_published', 1, {
        outcome: 'success',
        strategy: result.uploadStrategy
      });
      return NextResponse.json({
        ok: true,
        id: result.mediaId,
        mediaId: result.mediaId,
        creationId: result.creationId,
        permalink: result.permalink,
        uploadStrategy: result.uploadStrategy,
        username: session.igUsername
      });
    } finally {
      await cleanupRemoteBlobIfTemporary(staged.publicUrl);
      if (
        process.env.BLOB_READ_WRITE_TOKEN &&
        resolvedUrl.includes('.blob.vercel-storage.com/instagram-uploads/')
      ) {
        await del(resolvedUrl).catch(() => {});
      }
      if (fs.existsSync(/* turbopackIgnore: true */ staged.filePath)) {
        try {
          fs.unlinkSync(/* turbopackIgnore: true */ staged.filePath);
        } catch {
          // ignore
        }
      }
    }
  } catch (err) {
    metric('instagram.reels_published', 1, { outcome: 'error', strategy: 'unknown' });
    const status = err instanceof InstagramApiError ? err.status : 500;
    const rawMessage =
      err instanceof Error ? err.message : 'Falha inesperada ao publicar Reel no Instagram.';
    const message = translatePublishError('instagram', rawMessage);
    return NextResponse.json({ ok: false, error: message }, { status });
  } finally {
    metric('instagram.reels_publish_duration_ms', performance.now() - startedAt);
  }
}
