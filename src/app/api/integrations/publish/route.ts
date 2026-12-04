import { NextRequest, NextResponse } from 'next/server';
import {
  startAsyncPublishJob,
  validatePublishRequest
} from '@/lib/integrations/publishService';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import {
  isSocialProvider,
  type PublishMetadataByProvider,
  type SocialProvider
} from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const store = getSocialIntegrationsStore();
  const jobs = store.listUserJobs(user.userId, 20);
  return NextResponse.json({ jobs });
}

export async function POST(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  getSocialIntegrationsStore().hydrateFromRequestCookie(req, user.userId);

  const body = (await req.json().catch(() => ({}))) as {
    providers?: string[];
    stagedMediaId?: string;
    clipTitle?: string;
    metadata?: PublishMetadataByProvider;
  };

  const providers: SocialProvider[] = Array.from(
    new Set((body.providers || []).filter(isSocialProvider))
  );

  const stagedMediaId = body.stagedMediaId?.trim() || '';
  const metadata: PublishMetadataByProvider = body.metadata || {};

  const validation = validatePublishRequest({
    userId: user.userId,
    providers,
    stagedMediaId,
    metadata
  });

  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        validationByProvider: validation.validationByProvider
      },
      { status: 400 }
    );
  }

  const job = startAsyncPublishJob({
    userId: user.userId,
    providers,
    stagedMediaId,
    clipTitle: body.clipTitle || 'Clipe Viral',
    metadata
  });

  return NextResponse.json(
    {
      job,
      validationByProvider: validation.validationByProvider
    },
    { status: 202 }
  );
}
