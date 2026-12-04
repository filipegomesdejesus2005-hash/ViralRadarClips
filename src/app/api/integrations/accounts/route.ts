import { NextRequest, NextResponse } from 'next/server';
import { listProviderAdapters } from '@/lib/integrations/providers';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore, toPublicSocialAccount } from '@/lib/integrations/store';
import type { ProviderConfigStatus } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const store = getSocialIntegrationsStore();
  store.hydrateFromRequestCookie(req, user.userId);
  const userAccounts = store.listUserAccounts(user.userId);
  const byProvider = new Map(userAccounts.map((acc) => [acc.provider, acc]));

  const providers: ProviderConfigStatus[] = listProviderAdapters().map((adapter) => {
    const cfg = adapter.isConfigured();
    const account = byProvider.get(adapter.provider) || null;
    return {
      provider: adapter.provider,
      label: adapter.label,
      configured: cfg.configured,
      missingEnvVars: cfg.missingEnvVars,
      account: account ? toPublicSocialAccount(account) : null
    };
  });

  return NextResponse.json({
    providers,
    connectedCount: providers.filter((p) => Boolean(p.account)).length
  });
}
