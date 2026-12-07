export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VERIFICATION_TOKEN =
  process.env.TIKTOK_SITE_VERIFICATION?.trim() ||
  'tiktok-developers-site-verification=nD96mIKKHRQKSQm03EIkWWQ8vcx8eyhW';

export async function GET() {
  return new Response(VERIFICATION_TOKEN, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate'
    }
  });
}
