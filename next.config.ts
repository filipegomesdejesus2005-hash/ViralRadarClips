import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true
  },
  serverExternalPackages: ['ffmpeg-static'],
  outputFileTracingIncludes: {
    '/api/integrations/media/stage': ['./node_modules/ffmpeg-static/**/*'],
    '/api/[...path]': ['./node_modules/ffmpeg-static/**/*']
  }
};

export default nextConfig;
