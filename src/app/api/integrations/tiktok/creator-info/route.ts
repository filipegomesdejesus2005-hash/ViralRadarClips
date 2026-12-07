import { NextRequest, NextResponse } from 'next/server';
import { queryTikTokCreatorInfo } from '@/lib/integrations/providers/tiktok';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import { withAutoRefresh } from '@/lib/integrations/tokenManager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  try {
    const creatorInfo = await withAutoRefresh(user.userId, 'tiktok', async ({ accessToken }) =>
      queryTikTokCreatorInfo(accessToken)
    );
    return NextResponse.json({ ok: true, creatorInfo });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Falha ao consultar permissões de postagem do TikTok.';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
