import { NextRequest, NextResponse } from 'next/server';
import {
  clearInstagramSessionCookies,
  readInstagramSessionCookie
} from '@/lib/integrations/instagramUnified';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleDisconnect(req: NextRequest) {
  const store = getSocialIntegrationsStore();
  const user = getAuthenticatedUser(req);
  const igCookie = readInstagramSessionCookie(req);

  const userIdsToClean = new Set<string>();
  if (user?.userId) userIdsToClean.add(user.userId);
  if (igCookie?.igUserId) userIdsToClean.add(`instagram:${igCookie.igUserId}`);

  for (const uid of userIdsToClean) {
    await store.hydrateUser(req, uid);
    await store.deleteAccountPersisted(uid, 'instagram');
  }

  const res = NextResponse.json({ ok: true, disconnected: true });
  clearInstagramSessionCookies(res);
  if (user?.userId) {
    store.syncAccountsToResponseCookie(res, user.userId);
  }
  return res;
}

export async function POST(req: NextRequest) {
  return handleDisconnect(req);
}

export async function DELETE(req: NextRequest) {
  return handleDisconnect(req);
}
