import fs from 'fs';
import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import {
  cleanupRemoteBlobIfTemporary,
  getPublicMediaBaseUrl,
  stageVideoFromUrl
} from '@/lib/integrations/mediaPipeline';
import { getAppBaseUrl, getAuthenticatedUser } from '@/lib/integrations/session';
import type { VerticalCropConfig } from '@/lib/integrations/types';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  const rl = checkRateLimit(req, 'render-9x16', 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Muitas renderizações seguidas deste IP. Aguarde ${rl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const user = getAuthenticatedUser(req);
  const hasLegacySess =
    Boolean(req.cookies.get('radar_twitch_sess')?.value) ||
    Boolean(req.cookies.get('radar_kick_sess')?.value);
  if (!user && !hasLegacySess) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const baseUrl = getAppBaseUrl(req);
  const publicBaseUrl = getPublicMediaBaseUrl(baseUrl);

  try {
    const body = (await req.json().catch(() => ({}))) as {
      clipId?: string;
      platform?: string;
      mediaUrl?: string;
      cropConfig?: VerticalCropConfig;
    };

    const clipId = body.clipId?.trim();
    if (!clipId || !body.cropConfig) {
      return NextResponse.json(
        { error: 'Informe clipId e cropConfig para renderizar o vídeo 9:16.' },
        { status: 400 }
      );
    }

    const platform = body.platform === 'kick' ? 'kick' : 'twitch';
    const mediaParam =
      platform === 'kick' && body.mediaUrl?.trim()
        ? `&media_url=${encodeURIComponent(body.mediaUrl.trim())}`
        : '';
    const sourceUrl = `${baseUrl}/api/download-mp4/${encodeURIComponent(clipId)}?platform=${platform}${mediaParam}`;

    const staged = await stageVideoFromUrl({
      userId: user?.userId || 'render-download',
      videoUrl: sourceUrl,
      cookieHeader: req.headers.get('cookie') || undefined,
      publicBaseUrl,
      cropConfig: body.cropConfig,
      skipBlobUpload: true
    });

    try {
      const mp4Buffer = await fs.promises.readFile(staged.filePath);
      const safeName = clipId.replace(/[^a-zA-Z0-9_-]/g, '_');
      metric('media.render_9x16', 1, { outcome: 'success', platform });

      return new Response(new Uint8Array(mp4Buffer), {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(mp4Buffer.byteLength),
          'Content-Disposition': `attachment; filename="${safeName}-9x16.mp4"`,
          'Cache-Control': 'no-store'
        }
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
  } catch (err) {
    metric('media.render_9x16', 1, { outcome: 'error', platform: 'any' });
    const message =
      err instanceof Error ? err.message : 'Falha ao renderizar o vídeo vertical 9:16.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    metric('media.render_9x16_duration_ms', performance.now() - startedAt);
  }
}
