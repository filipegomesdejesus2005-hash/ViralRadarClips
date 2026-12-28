import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import {
  createBrowserSessionUser,
  getAuthenticatedUser
} from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import {
  getTikTokAnalyticsForUser,
  parseAnalyticsPeriod
} from '@/lib/integrations/tiktokAnalytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const startedAt = performance.now();
  const period = parseAnalyticsPeriod(req.nextUrl.searchParams.get('period'));
  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const demoMode = req.nextUrl.searchParams.get('demo') === '1';

  let outcome = 'ok';

  try {
    const existingUser = getAuthenticatedUser(req);
    const pendingSessionRes = existingUser ? null : NextResponse.json({});
    const user =
      existingUser || createBrowserSessionUser(pendingSessionRes!, req);

    const store = getSocialIntegrationsStore();
    await store.hydrateUser(req, user.userId);

    const payload = await getTikTokAnalyticsForUser({
      userId: user.userId,
      period,
      forceRefresh,
      demoMode
    });

    outcome = payload.status;
    metric('tiktok.analytics.fetched', 1, {
      outcome: payload.status,
      period,
      cached: String(payload.cached)
    });

    const res = NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, no-store'
      }
    });

    if (pendingSessionRes) {
      for (const c of pendingSessionRes.cookies.getAll()) {
        res.cookies.set(c);
      }
    }
    store.syncAccountsToResponseCookie(res, user.userId);
    return res;
  } catch (err) {
    outcome = 'exception';
    metric('tiktok.analytics.fetched', 1, {
      outcome: 'exception',
      period,
      cached: 'false'
    });
    const message =
      err instanceof Error
        ? err.message
        : 'Erro interno ao processar analytics do TikTok.';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    metric('tiktok.analytics.duration_ms', Math.round(performance.now() - startedAt), {
      outcome,
      period
    });
  }
}
