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
  type SocialProvider,
  type StagedMediaRecord
} from '@/lib/integrations/types';
import { checkRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const store = getSocialIntegrationsStore();
  const jobs = await store.listUserJobsPersisted(user.userId, 20);
  return NextResponse.json({ jobs });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, 'social-publish', 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Muitas publicações seguidas deste IP. Aguarde ${rl.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  await getSocialIntegrationsStore().hydrateUser(req, user.userId);

  const body = (await req.json().catch(() => ({}))) as {
    providers?: string[];
    stagedMediaId?: string;
    stagedMedia?: Partial<StagedMediaRecord>;
    clipTitle?: string;
    metadata?: PublishMetadataByProvider;
  };

  const providers: SocialProvider[] = Array.from(
    new Set((body.providers || []).filter(isSocialProvider))
  );

  const stagedMediaId = body.stagedMediaId?.trim() || '';
  const metadata: PublishMetadataByProvider = body.metadata || {};

  const validation = await validatePublishRequest({
    userId: user.userId,
    providers,
    stagedMediaId,
    stagedMediaHint: body.stagedMedia,
    metadata
  });

  if (!validation.ok || !validation.media) {
    return NextResponse.json(
      {
        error: validation.error,
        validationByProvider: validation.validationByProvider
      },
      { status: 400 }
    );
  }

  const job = await startAsyncPublishJob({
    userId: user.userId,
    providers,
    media: validation.media,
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
