import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const execFileAsync = promisify(execFile);

function resolveFfmpegBin(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const staticBin = require('ffmpeg-static') as string | null;
    if (staticBin && fs.existsSync(/* turbopackIgnore: true */ staticBin)) {
      return staticBin;
    }
  } catch {
    // fallback
  }
  return 'ffmpeg';
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'captions-transcribe', 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Muitas transcrições seguidas. Aguarde ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  // Sem chave cloud paga/externa configurada, sinaliza em 1ms para o cliente usar o motor Whisper Neural gratuito no navegador
  if (!groqKey && !openaiKey) {
    return NextResponse.json({
      available: false,
      reason: 'use_browser_neural'
    });
  }

  const user = getAuthenticatedUser(req);
  const hasLegacyAuth =
    Boolean(req.cookies.get('radar_twitch_sess')?.value) ||
    Boolean(req.cookies.get('radar_kick_sess')?.value);
  if (!user && !hasLegacyAuth) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    clipId?: string;
    platform?: 'twitch' | 'kick';
    videoUrl?: string;
    trimStartSec?: number;
    trimEndSec?: number;
    language?: 'pt' | 'en' | 'es';
  };

  const clipId = String(body.clipId || '').trim();
  const platform = body.platform === 'kick' ? 'kick' : 'twitch';
  if (!clipId) {
    return NextResponse.json({ available: false, reason: 'missing_clip_id' });
  }

  const trimStart = Math.max(0, Number(body.trimStartSec) || 0);
  const trimEnd = Number(body.trimEndSec) || 0;
  const trimDur = trimEnd > trimStart + 0.4 ? Math.min(120, trimEnd - trimStart) : 90;

  const baseUrl = req.nextUrl.origin;
  const qs = new URLSearchParams({ id: clipId, platform });
  if (body.videoUrl) qs.set('media_url', body.videoUrl);
  const localStreamUrl = `${baseUrl}/api/stream-mp4?${qs.toString()}`;

  const tmpId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const tmpVid = path.join(os.tmpdir(), `vr_cap_src_${tmpId}.mp4`);
  const tmpMp3 = path.join(os.tmpdir(), `vr_cap_aud_${tmpId}.mp3`);

  try {
    const vidRes = await fetch(localStreamUrl, {
      headers: { Cookie: req.headers.get('cookie') || '' }
    });
    if (!vidRes.ok) {
      return NextResponse.json({ available: false, reason: 'video_fetch_failed' });
    }
    const buf = Buffer.from(await vidRes.arrayBuffer());
    fs.writeFileSync(tmpVid, buf);

    const ffmpegBin = resolveFfmpegBin();
    await execFileAsync(/* turbopackIgnore: true */ ffmpegBin, [
      '-y',
      ...(trimStart > 0.05 ? ['-ss', String(trimStart)] : []),
      '-t',
      String(trimDur),
      '-i',
      tmpVid,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-b:a',
      '32k',
      tmpMp3
    ]);

    const audioBytes = fs.readFileSync(tmpMp3);
    const form = new FormData();
    form.append('file', new Blob([audioBytes], { type: 'audio/mpeg' }), 'clip.mp3');
    form.append('model', groqKey ? 'whisper-large-v3-turbo' : 'whisper-1');
    form.append('language', body.language || 'pt');
    form.append('response_format', 'verbose_json');
    form.append('timestamp_granularities[]', 'word');

    const endpoint = groqKey
      ? 'https://api.groq.com/openai/v1/audio/transcriptions'
      : 'https://api.openai.com/v1/audio/transcriptions';
    const apiKey = groqKey || openaiKey!;

    const aiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    });

    if (!aiRes.ok) {
      return NextResponse.json({ available: false, reason: 'provider_failed' });
    }

    const aiJson = (await aiRes.json()) as {
      words?: Array<{ word?: string; start?: number; end?: number }>;
      segments?: Array<{ text?: string; start?: number; end?: number }>;
    };

    const chunks =
      Array.isArray(aiJson.words) && aiJson.words.length > 0
        ? aiJson.words.map((w) => ({
            text: String(w.word || ''),
            timestamp: [Number(w.start) || 0, Number(w.end) || 0] as [number, number]
          }))
        : (aiJson.segments || []).map((s) => ({
            text: String(s.text || ''),
            timestamp: [Number(s.start) || 0, Number(s.end) || 0] as [number, number]
          }));

    return NextResponse.json({
      available: true,
      chunks,
      effectiveStartSec: trimStart,
      effectiveEndSec: trimStart + trimDur
    });
  } catch {
    return NextResponse.json({ available: false, reason: 'exception_fallback' });
  } finally {
    for (const f of [tmpVid, tmpMp3]) {
      try {
        if (fs.existsSync(/* turbopackIgnore: true */ f)) {
          fs.unlinkSync(/* turbopackIgnore: true */ f);
        }
      } catch {
        // ignore
      }
    }
  }
}
