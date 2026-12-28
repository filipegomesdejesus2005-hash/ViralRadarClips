import type { Metadata } from 'next';
import './globals.css';

const siteUrl =
  process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/+$/, '') ||
  'https://viralradarclips.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'Viral Radar',
  title: {
    default: 'Viral Radar — Cortes da Twitch e Kick em 9:16 (Beta Gratuito)',
    template: '%s | Viral Radar'
  },
  description:
    'Monitore lives e clipes virais da Twitch e da Kick em tempo real, corte em 9:16 com IA no navegador e publique direto no TikTok, Instagram Reels e YouTube Shorts. 100% gratuito no Beta Aberto.',
  keywords: [
    'cortes twitch',
    'cortes kick',
    'clipador',
    'editor vertical 9:16',
    'baixar clipes kick mp4',
    'tiktok clips',
    'instagram reels',
    'youtube shorts'
  ],
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url: siteUrl,
    siteName: 'Viral Radar',
    title: 'Viral Radar — Cortes da Twitch e Kick em 9:16 (Beta Gratuito)',
    description:
      'Monitore lives e clipes virais da Twitch e da Kick em tempo real, edite em 9:16 com IA e publique direto no TikTok, Instagram Reels e YouTube Shorts.'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Viral Radar — Cortes da Twitch e Kick em 9:16 (Beta Gratuito)',
    description:
      'Monitore lives e clipes virais da Twitch e da Kick e publique cortes 9:16 no TikTok, Instagram Reels e YouTube Shorts.'
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <head>
        <meta
          name="tiktok-developers-site-verification"
          content="8OQu4ivmaUS3qB31W5v5bFEnuftHJFbJ"
        />
        <meta
          name="tiktok-developers-site-verification"
          content="3IQo1adpHEtnCXnbsC7hBDYdh6WCVhv4"
        />
        <meta
          name="tiktok-developers-site-verification"
          content="nD96mIKKHRQKSQm03EIkWWQ8vcx8eyhW"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&family=JetBrains+Mono:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
