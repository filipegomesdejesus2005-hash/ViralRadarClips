import { NextRequest, NextResponse } from 'next/server';
import { queryTikTokCreatorInfo } from '@/lib/integrations/providers/tiktok';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import { withAutoRefresh } from '@/lib/integrations/tokenManager';
import type { TikTokCreatorInfo } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Cache curto de 60s por usuário para abrir vários clipes seguidos em 0ms sem estourar o rate-limit (20 req/min) do TikTok
const CREATOR_INFO_TTL_MS = 60 * 1000;
const creatorInfoCache = new Map<string, { data: TikTokCreatorInfo; expiresAt: number }>();

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const store = getSocialIntegrationsStore();
  await store.hydrateUser(req, user.userId);
  const existing = store.getAccount(user.userId, 'tiktok');
  if (!existing) {
    return NextResponse.json({ error: 'Conta do TikTok não conectada.' }, { status: 404 });
  }

  const forceRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  const cacheKey = `${user.userId}:${existing.providerAccountId}`;
  const cached = !forceRefresh ? creatorInfoCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ok: true, creatorInfo: cached.data, cached: true });
  }

  try {
    const creatorInfo = await withAutoRefresh(user.userId, 'tiktok', async ({ accessToken }) =>
      queryTikTokCreatorInfo(accessToken)
    );
    creatorInfoCache.set(cacheKey, {
      data: creatorInfo,
      expiresAt: Date.now() + CREATOR_INFO_TTL_MS
    });
    return NextResponse.json({ ok: true, creatorInfo });
  } catch (err) {
    if (cached) {
      return NextResponse.json({ ok: true, creatorInfo: cached.data, cached: true });
    }
    const message =
      err instanceof Error ? err.message : 'Falha ao consultar permissões de postagem do TikTok.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
