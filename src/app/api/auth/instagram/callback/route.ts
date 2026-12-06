import { metric } from '@vercel/functions';
import { NextRequest, NextResponse } from 'next/server';
import {
  clearInstagramOAuthStateCookie,
  exchangeMetaOAuthCode,
  fetchLinkedInstagramAccount,
  getInstagramCallbackUri,
  getPublicBaseUrl,
  readInstagramOAuthStateCookie,
  setInstagramSessionCookie
} from '@/lib/integrations/instagramUnified';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const baseUrl = getPublicBaseUrl(req);

  const redirectWithError = (message: string) => {
    metric('instagram.oauth_callback', 1, { outcome: 'error' });
    const res = NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&integration_error=${encodeURIComponent(message)}`
    );
    clearInstagramOAuthStateCookie(res);
    return res;
  };

  const searchParams = req.nextUrl.searchParams;
  const oauthError = searchParams.get('error');
  if (oauthError) {
    const desc =
      searchParams.get('error_description') ||
      searchParams.get('error_message') ||
      oauthError;
    return redirectWithError(`Autorização do Instagram cancelada ou recusada: ${desc}`);
  }

  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  if (!code) {
    return redirectWithError('Código de autorização (code) ausente no retorno da Meta.');
  }

  const statePayload = readInstagramOAuthStateCookie(req);
  if (!statePayload || !returnedState || statePayload.state !== returnedState) {
    return redirectWithError(
      'Falha de validação de segurança (state OAuth inválido ou expirado). Tente conectar novamente.'
    );
  }

  const redirectUri = getInstagramCallbackUri(req);

  try {
    const tokenBundle = await exchangeMetaOAuthCode({
      code,
      redirectUri
    });

    const linked = await fetchLinkedInstagramAccount(tokenBundle.accessToken);
    const cleanUsername = linked.igUsername.replace(/^@/, '');
    const handle = `@${cleanUsername}`;
    const nowIso = new Date().toISOString();

    const currentUser = getAuthenticatedUser(req);
    const ownerUserId =
      currentUser?.userId || statePayload.userId || `instagram:${linked.igUserId}`;

    const store = getSocialIntegrationsStore();
    await store.hydrateUser(req, ownerUserId);
    await store.upsertAccountPersisted({
      userId: ownerUserId,
      provider: 'instagram',
      providerAccountId: linked.igUserId,
      handle,
      displayName: linked.displayName || handle,
      avatarUrl: linked.avatarUrl,
      accessToken: tokenBundle.accessToken,
      refreshToken: tokenBundle.accessToken,
      expiresAt: tokenBundle.expiresAt,
      scopes: [
        'instagram_basic',
        'instagram_content_publish',
        'pages_show_list',
        'pages_read_engagement'
      ],
      meta: {
        igUserId: linked.igUserId,
        facebookPageId: linked.pageId || undefined,
        facebookPageName: linked.pageName || undefined
      }
    });

    const res = NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&connected=instagram`
    );

    clearInstagramOAuthStateCookie(res);
    setInstagramSessionCookie(res, {
      accessToken: tokenBundle.accessToken,
      expiresAt: tokenBundle.expiresAt,
      igUserId: linked.igUserId,
      igUsername: cleanUsername,
      displayName: linked.displayName || handle,
      avatarUrl: linked.avatarUrl,
      pageId: linked.pageId,
      pageName: linked.pageName,
      connectedAt: nowIso
    });
    store.syncAccountsToResponseCookie(res, ownerUserId);

    metric('instagram.oauth_callback', 1, { outcome: 'success' });
    return res;
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Erro inesperado ao concluir a autenticação com a Meta Graph API.';
    return redirectWithError(msg);
  }
}
