import crypto from 'crypto';
import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import { runScheduledTikTokDailySnapshots } from '@/lib/integrations/tiktokAnalytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

function isAuthorizedScheduleRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) return false;
  const authHeader = req.headers.get('authorization') || '';
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function executeSnapshotJob(req: NextRequest): Promise<NextResponse> {
  if (!isAuthorizedScheduleRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = performance.now();
  try {
    const summary = await runScheduledTikTokDailySnapshots();
    metric('tiktok.snapshots.scheduled_run', 1, {
      outcome: 'ok'
    });
    metric('tiktok.snapshots.accounts_synced', summary.syncedAccounts, {
      outcome: 'ok'
    });
    return NextResponse.json({
      ok: true,
      ...summary,
      durationMs: Math.round(performance.now() - startedAt)
    });
  } catch (err) {
    metric('tiktok.snapshots.scheduled_run', 1, {
      outcome: 'error'
    });
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao executar snapshot diário.'
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return executeSnapshotJob(req);
}

export async function GET(req: NextRequest) {
  return executeSnapshotJob(req);
}
