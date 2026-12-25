import { NextRequest, NextResponse } from 'next/server';
import { resolveInstagramSession } from '@/lib/integrations/instagramUnified';
import { listProviderAdapters } from '@/lib/integrations/providers';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore, toPublicSocialAccount } from '@/lib/integrations/store';
import type { ProviderConfigStatus, PublicSocialAccount } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  const store = getSocialIntegrationsStore();

  if (user) {
    await store.hydrateUser(req, user.userId);
  }

  const userAccounts = user ? store.listUserAccounts(user.userId) : [];
  const byProvider = new Map(userAccounts.map((acc) => [acc.provider, acc]));

  const igSession = await resolveInstagramSession(req);

  const providers: ProviderConfigStatus[] = listProviderAdapters().map((adapter) => {
    const cfg = adapter.isConfigured();
    const account = byProvider.get(adapter.provider) || null;
    let publicAccount: PublicSocialAccount | null = account
      ? toPublicSocialAccount(account)
      : null;

    if (!publicAccount && adapter.provider === 'instagram' && igSession) {
      const handle = `@${igSession.igUsername.replace(/^@/, '')}`;
      publicAccount = {
        id: `ig_${igSession.igUserId}`,
        provider: 'instagram',
        providerAccountId: igSession.igUserId,
        handle,
        displayName: igSession.displayName || handle,
        avatarUrl: igSession.avatarUrl,
        expiresAt: igSession.expiresAt,
        scopes: ['instagram_basic', 'instagram_content_publish'],
        connectedAt: igSession.connectedAt,
        updatedAt: igSession.connectedAt
      };
    }

    const isTiktokSandbox =
      adapter.provider === 'tiktok' &&
      Boolean(process.env.TIKTOK_CLIENT_KEY?.trim().startsWith('sbaw'));

    return {
      provider: adapter.provider,
      label: adapter.label,
      configured: cfg.configured,
      sandboxMode: isTiktokSandbox,
      missingEnvVars: cfg.missingEnvVars,
      account: publicAccount
    };
  });

  return NextResponse.json({
    providers,
    connectedCount: providers.filter((p) => Boolean(p.account)).length
  });
}
