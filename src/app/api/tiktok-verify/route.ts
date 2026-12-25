import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KNOWN_TOKENS: Record<string, string> = {
  'tiktok8OQu4ivmaUS3qB31W5v5bFEnuftHJFbJ.txt':
    'tiktok-developers-site-verification=8OQu4ivmaUS3qB31W5v5bFEnuftHJFbJ',
  'tiktok3IQo1adpHEtnCXnbsC7hBDYdh6WCVhv4.txt':
    'tiktok-developers-site-verification=3IQo1adpHEtnCXnbsC7hBDYdh6WCVhv4',
  'tiktoknD96mIKKHRQKSQm03EIkWWQ8vcx8eyhW.txt':
    'tiktok-developers-site-verification=nD96mIKKHRQKSQm03EIkWWQ8vcx8eyhW'
};

const DEFAULT_VERIFICATION =
  process.env.TIKTOK_SITE_VERIFICATION?.trim() ||
  'tiktok-developers-site-verification=8OQu4ivmaUS3qB31W5v5bFEnuftHJFbJ';

export async function GET(req: NextRequest) {
  const requestedFile = req.nextUrl.searchParams.get('file') || '';
  const body = KNOWN_TOKENS[requestedFile] || DEFAULT_VERIFICATION;

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate'
    }
  });
}
