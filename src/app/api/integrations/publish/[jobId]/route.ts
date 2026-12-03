import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }

  const { jobId } = await context.params;
  const store = getSocialIntegrationsStore();
  const job = store.getJob(jobId, user.userId);
  if (!job) {
    return NextResponse.json({ error: 'Job de publicação não encontrado.' }, { status: 404 });
  }

  return NextResponse.json({ job });
}
