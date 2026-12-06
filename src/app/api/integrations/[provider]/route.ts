import { NextRequest, NextResponse } from 'next/server';
import { clearInstagramSessionCookies } from '@/lib/integrations/instagramUnified';
import { getProviderAdapter } from '@/lib/integrations/providers';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import { isSocialProvider } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (!isSocialProvider(provider)) {
    return NextResponse.json({ error: 'Provedor inválido.' }, { status: 400 });
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const store = getSocialIntegrationsStore();
  await store.hydrateUser(req, user.userId);
  const existing = store.getAccount(user.userId, provider);
  if (existing) {
    const adapter = getProviderAdapter(provider);
    if (adapter.revokeToken) {
      await adapter.revokeToken(existing).catch(() => {});
    }
    await store.deleteAccountPersisted(user.userId, provider);
  }

  const res = NextResponse.json({ ok: true, provider });
  if (provider === 'instagram') {
    clearInstagramSessionCookies(res);
  }
  store.syncAccountsToResponseCookie(res, user.userId);
  return res;
}
