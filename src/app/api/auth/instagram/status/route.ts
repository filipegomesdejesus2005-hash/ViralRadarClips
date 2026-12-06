import { NextRequest, NextResponse } from 'next/server';
import {
  checkInstagramEnvConfig,
  resolveInstagramSession
} from '@/lib/integrations/instagramUnified';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cfg = checkInstagramEnvConfig();
  const session = await resolveInstagramSession(req);

  if (!session) {
    return NextResponse.json({
      connected: false,
      configured: cfg.configured,
      missingEnvVars: cfg.missingEnvVars,
      igUserId: null,
      username: null,
      handle: null,
      displayName: null,
      avatarUrl: null,
      expiresAt: null
    });
  }

  const cleanUsername = session.igUsername.replace(/^@/, '');
  return NextResponse.json({
    connected: true,
    configured: cfg.configured,
    missingEnvVars: cfg.missingEnvVars,
    igUserId: session.igUserId,
    username: cleanUsername,
    handle: `@${cleanUsername}`,
    displayName: session.displayName || `@${cleanUsername}`,
    avatarUrl: session.avatarUrl,
    expiresAt: session.expiresAt,
    connectedAt: session.connectedAt
  });
}
