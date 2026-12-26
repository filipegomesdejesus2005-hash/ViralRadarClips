import { NextRequest } from 'next/server';
import { handleSocialOAuthCallback } from '@/app/api/integrations/[provider]/callback/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleSocialOAuthCallback(req, 'tiktok');
}
