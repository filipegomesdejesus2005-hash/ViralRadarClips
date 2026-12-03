import { Readable } from 'stream';
import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicMediaBaseUrl,
  stageVideoFromStream,
  stageVideoFromUrl
} from '@/lib/integrations/mediaPipeline';
import { getAppBaseUrl, getAuthenticatedUser } from '@/lib/integrations/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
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
        originalName: file.name || 'clip.webm',
        mimeType: file.type || 'video/webm',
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
          expiresAt: staged.expiresAt
        }
      });
    }

    const body = (await req.json().catch(() => ({}))) as { videoUrl?: string };
    const rawUrl = body.videoUrl?.trim();
    if (!rawUrl) {
      return NextResponse.json(
        { error: 'Informe um arquivo de vídeo ou "videoUrl" válida.' },
        { status: 400 }
      );
    }

    const resolvedUrl = rawUrl.startsWith('/') ? `${baseUrl}${rawUrl}` : rawUrl;
    const staged = await stageVideoFromUrl({
      userId: user.userId,
      videoUrl: resolvedUrl,
      cookieHeader: req.headers.get('cookie') || undefined,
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
        expiresAt: staged.expiresAt
      }
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Falha ao preparar mídia para publicação.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
