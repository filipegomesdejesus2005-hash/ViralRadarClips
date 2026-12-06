import { getProviderAdapter } from './providers';
import { ProviderHttpError } from './providers/tiktok';
import { getSocialIntegrationsStore } from './store';
import type { SocialAccountRecord, SocialProvider } from './types';

const REFRESH_SKEW_MS = 5 * 60 * 1000; // renova 5 min antes de expirar

export function isTokenExpiringSoon(account: SocialAccountRecord, now = Date.now()): boolean {
  if (!account.expiresAt) return false;
  return account.expiresAt - now <= REFRESH_SKEW_MS;
}

/**
 * Garante um access_token válido no servidor, renovando automaticamente via refresh_token
 * caso o token esteja expirado ou próximo de expirar.
 */
export async function ensureFreshAccountToken(
  userId: string,
  provider: SocialProvider,
  forceRefresh = false
): Promise<{ account: SocialAccountRecord; accessToken: string }> {
  const store = getSocialIntegrationsStore();
  const account = store.getAccount(userId, provider);
  if (!account) {
    throw new ProviderHttpError(provider, 404, `Conta ${provider} não conectada.`);
  }

  if (!forceRefresh && !isTokenExpiringSoon(account)) {
    return { account, accessToken: account.accessToken };
  }

  const adapter = getProviderAdapter(provider);
  const refreshed = await adapter.refreshAccessToken(account);
  const updated =
    (await store.updateAccountTokensPersisted(userId, provider, {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAt: refreshed.expiresAt,
      scopes: refreshed.scopes
    })) || account;

  return { account: updated, accessToken: updated.accessToken };
}

/**
 * Executa uma operação autenticada no provedor e, se receber HTTP 401,
 * renova o token uma vez automaticamente no servidor e repete a operação.
 */
export async function withAutoRefresh<T>(
  userId: string,
  provider: SocialProvider,
  operation: (ctx: { account: SocialAccountRecord; accessToken: string }) => Promise<T>
): Promise<T> {
  const initial = await ensureFreshAccountToken(userId, provider, false);
  try {
    return await operation(initial);
  } catch (err) {
    if (err instanceof ProviderHttpError && err.status === 401) {
      const refreshed = await ensureFreshAccountToken(userId, provider, true);
      return await operation(refreshed);
    }
    throw err;
  }
}
