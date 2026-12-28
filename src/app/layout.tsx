import type { Metadata } from 'next';
import localFont from 'next/font/local';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './globals.css';

const interSans = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-inter',
  weight: '100 900',
  style: 'normal',
  display: 'swap'
});

const jetbrainsMono = localFont({
  src: '../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
  variable: '--font-jetbrains-mono',
  weight: '100 800',
  style: 'normal',
  display: 'swap'
});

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
    <html
      lang="pt-BR"
      className={`dark ${interSans.variable} ${jetbrainsMono.variable}`}
    >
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
      </head>
      <body className="min-h-screen bg-[#070B0A] font-sans text-[#F4F7F6] antialiased selection:bg-emerald-500/25 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
