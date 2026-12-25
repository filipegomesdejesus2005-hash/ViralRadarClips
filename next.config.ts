import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true
  },
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/api/integrations/media/stage': ['./node_modules/ffmpeg-static/**/*'],
    '/api/integrations/media/render-9x16': ['./node_modules/ffmpeg-static/**/*'],
    '/api/integrations/publish': ['./node_modules/ffmpeg-static/**/*'],
    '/api/instagram/publish': ['./node_modules/ffmpeg-static/**/*'],
    '/api/[...path]': ['./node_modules/ffmpeg-static/**/*']
  },
  async rewrites() {
    return [
      {
        source: '/:file(tiktok.*\\.txt)',
        destination: '/api/tiktok-verify?file=:file'
      },
      {
        source: '/:prefix+/:file(tiktok.*\\.txt)',
        destination: '/api/tiktok-verify?file=:file'
      }
    ];
  }
};

export default nextConfig;
