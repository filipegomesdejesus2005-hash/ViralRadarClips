'use client';

import { useState } from 'react';
import {
  BarChart3,
  Flame,
  Menu,
  Radio,
  Scissors,
  Smartphone,
  Sparkles,
  TrendingUp,
  X,
  Zap
} from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { Button, text } from '@/components/saas-landing-page/ui';
import { useOAuthLogin } from '@/components/landing/OAuthLoginModal';

const NAV_LINKS = [
  { label: 'Como funciona', href: '#how-it-works' },
  { label: 'Estúdio 9:16 & Analytics', href: '#features' },
  { label: 'Para Clipadores', href: '#customers' },
  { label: 'Beta Gratuito', href: '#pricing' },
  { label: 'FAQ', href: '#faq' }
];

function NavBar() {
  const [open, setOpen] = useState(false);
  const { startOAuthLogin, getAuthHref } = useOAuthLogin();

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#070B0A]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="#top" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-400/30 bg-gradient-to-br from-violet-500/25 to-emerald-500/15 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.2)]">
            <Zap className="h-4 w-4 fill-emerald-300/20" />
          </span>
          <span className="text-base font-semibold tracking-tight text-white">Viral Radar</span>
          <span className="hidden rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 sm:inline-flex">
            BETA GRATUITO
          </span>
        </a>

        <nav className="hidden items-center gap-6 md:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-xs font-medium text-[#94A39F] transition hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Button
            href={getAuthHref('kick')}
            onClick={(e) => startOAuthLogin('kick', e)}
            variant="outline"
            className="min-h-9 px-3.5 py-1.5 text-xs"
          >
            <SiKick className="h-3.5 w-3.5 text-[#53FC18]" />
            Entrar com Kick
          </Button>
          <Button
            href={getAuthHref('twitch')}
            onClick={(e) => startOAuthLogin('twitch', e)}
            variant="solid"
            className="min-h-9 px-3.5 py-1.5 text-xs"
          >
            <SiTwitch className="h-3.5 w-3.5 text-violet-200" />
            Entrar com Twitch
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Fechar menu' : 'Abrir menu'}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0E1413] text-zinc-300 md:hidden cursor-pointer"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/[0.06] bg-[#090E0D] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="text-sm font-medium text-zinc-300 hover:text-white"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
              <Button
                href={getAuthHref('twitch')}
                onClick={(e) => {
                  setOpen(false);
                  startOAuthLogin('twitch', e);
                }}
                variant="solid"
                className="w-full text-xs"
              >
                <SiTwitch className="h-3.5 w-3.5" />
                Twitch
              </Button>
              <Button
                href={getAuthHref('kick')}
                onClick={(e) => {
                  setOpen(false);
                  startOAuthLogin('kick', e);
                }}
                variant="outline"
                className="w-full text-xs"
              >
                <SiKick className="h-3.5 w-3.5 text-[#53FC18]" />
                Kick
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function ProductBentoPreview() {
  return (
    <div className="mx-auto mt-12 w-full max-w-6xl">
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0B1110]/90 p-3 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-5">
        {/* Top bar simulando o workspace real */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-[#080D0C] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
              LIVE RADAR
            </span>
            <span className="rounded-lg border border-purple-500/25 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-300">
              Twitch
            </span>
            <span className="rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              Kick
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-[#94A39F]">
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Sync 30s ativo
            </span>
            <span className="hidden sm:inline">Estúdio 9:16 Cinema-Fit · Analytics TikTok</span>
          </div>
        </div>

        {/* 3 cartões de fluxo real: Radar Views/h | Estúdio 9:16 | Analytics TikTok */}
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1.08fr_0.92fr_1fr]">
          {/* Coluna 1: Radar de Clipes Explosivos */}
          <div className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0E1514]/85 p-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Flame className="h-3.5 w-3.5 text-emerald-400" />
                  Clipes Subindo Agora
                </span>
                <span className="font-mono text-[11px] tabular-nums text-emerald-300">
                  views/hora
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {[
                  {
                    streamer: 'Gaules',
                    platform: 'twitch' as const,
                    title: 'CLUTCH 1V5 INSANO NO ÚLTIMO SEGUNDO',
                    velocity: '1.840/h',
                    views: '4,2 mil'
                  },
                  {
                    streamer: 'Coringa',
                    platform: 'kick' as const,
                    title: 'REAÇÃO AO VIVO QUANDO VIU O CLIP',
                    velocity: '1.290/h',
                    views: '2,9 mil'
                  },
                  {
                    streamer: 'gORDOx',
                    platform: 'multi' as const,
                    title: 'MULTISTREAM TWITCH + KICK EM ALTA',
                    velocity: '940/h',
                    views: '1,7 mil'
                  }
                ].map((item) => (
                  <div
                    key={item.title}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.05] bg-[#090E0D] px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-white">{item.streamer}</span>
                        {item.platform === 'twitch' && (
                          <span className="rounded border border-purple-500/25 bg-purple-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-purple-300">
                            Twitch
                          </span>
                        )}
                        {item.platform === 'kick' && (
                          <span className="rounded border border-emerald-500/25 bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-300">
                            Kick
                          </span>
                        )}
                        {item.platform === 'multi' && (
                          <span className="rounded border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-violet-200">
                            Multistream
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#94A39F]">{item.title}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-xs font-semibold text-emerald-300">{item.velocity}</div>
                      <div className="text-[10px] text-[#647470]">{item.views}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/[0.05] pt-2.5 text-[11px] text-[#94A39F]">
              <span className="inline-flex items-center gap-1">
                <Radio className="h-3 w-3 text-rose-400" />
                HLS (.m3u8) da Kick → MP4 automático
              </span>
              <span className="font-mono text-emerald-300">0s espera</span>
            </div>
          </div>

          {/* Coluna 2: Estúdio Vertical 9:16 Cinema-Fit */}
          <div className="flex flex-col justify-between rounded-2xl border border-violet-400/20 bg-gradient-to-b from-[#11121D]/90 to-[#0C1211]/90 p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Smartphone className="h-3.5 w-3.5 text-violet-300" />
                Estúdio Vertical 9:16
              </span>
              <span className="rounded-md border border-violet-400/30 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
                Cinema-Fit 100%
              </span>
            </div>

            <div className="my-3 mx-auto flex w-full max-w-[210px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#060908] p-1.5 shadow-lg">
              <div className="relative flex h-16 items-center justify-center rounded-t-xl border border-purple-400/30 bg-gradient-to-br from-purple-900/40 via-[#12101B] to-black">
                <span className="absolute top-1.5 left-1.5 rounded bg-purple-600/85 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                  WEBCAM · IA 98%
                </span>
                <Sparkles className="h-4 w-4 text-purple-300" />
              </div>
              <div className="h-0.5 w-full bg-[#9146ff]" />
              <div className="relative flex h-28 flex-col items-center justify-center rounded-b-xl border border-emerald-400/25 bg-gradient-to-b from-emerald-950/40 via-[#091210] to-black px-2 text-center">
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-extrabold tracking-tight text-zinc-950">
                  OLHA ESSE CLUTCH 🔥
                </span>
                <span className="mt-1.5 font-mono text-[10px] text-emerald-300">
                  #cortes #fyp #live
                </span>
                <span className="absolute bottom-1.5 right-2 text-[9px] font-medium text-white/40">
                  Viral Radar
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#94A39F]">
              <span className="inline-flex items-center gap-1">
                <Scissors className="h-3 w-3 text-violet-300" />
                Corte + Frases/#Tags fixas
              </span>
              <span className="font-mono text-violet-200">720×1280 H.264</span>
            </div>
          </div>

          {/* Coluna 3: Publicação TikTok + Analytics Display API v2 */}
          <div className="flex flex-col justify-between rounded-2xl border border-emerald-400/20 bg-[#0E1514]/90 p-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
                  Publicação &amp; Analytics TikTok
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  <SiTiktok className="h-2.5 w-2.5" />
                  Ativo
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-white/[0.05] bg-[#090E0D] p-2.5">
                  <span className="text-[10px] text-[#94A39F]">Views dos Cortes</span>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white">
                    214,8 mil
                  </div>
                  <span className="font-mono text-[10px] text-emerald-400">+28,4% no período</span>
                </div>
                <div className="rounded-xl border border-white/[0.05] bg-[#090E0D] p-2.5">
                  <span className="text-[10px] text-[#94A39F]">Taxa Engajamento</span>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                    14,8%
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#94A39F]">
                    <TrendingUp className="h-2.5 w-2.5 text-emerald-400" />
                    Display API v2
                  </span>
                </div>
              </div>

              {/* Mini gráfico SVG leve sem JS */}
              <div className="mt-2.5 rounded-xl border border-white/[0.05] bg-[#090E0D] p-2.5">
                <svg viewBox="0 0 240 54" className="h-13 w-full" aria-hidden="true">
                  <defs>
                    <linearGradient id="heroEmeraldFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,44 C32,40 48,26 82,30 C116,34 138,10 174,14 C202,17 218,6 240,4 L240,54 L0,54 Z"
                    fill="url(#heroEmeraldFill)"
                  />
                  <path
                    d="M0,44 C32,40 48,26 82,30 C116,34 138,10 174,14 C202,17 218,6 240,4"
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2.5 text-[10px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <SiTiktok className="h-3 w-3" />
                Direct Post + Métricas
              </span>
              <span className="inline-flex items-center gap-2 text-[#647470]">
                <span className="inline-flex items-center gap-1">
                  <SiInstagram className="h-3 w-3" />
                  <SiYoutube className="h-3 w-3" />
                  Reels/Shorts: Em breve
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  const { startOAuthLogin, getAuthHref } = useOAuthLogin();

  return (
    <div id="top" className="relative isolate w-full">
      <NavBar />

      <section
        aria-labelledby="viral-radar-hero-heading"
        className="relative px-4 pt-14 pb-16 sm:px-6 sm:pt-20 md:pb-22 lg:px-8"
      >
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-5 text-center sm:gap-6">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/[0.08] bg-[#0C1211]/90 px-4 py-1.5 text-xs font-medium text-[#94A39F] backdrop-blur-md">
            <SiTwitch className="h-3.5 w-3.5 text-[#9146FF]" />
            <SiKick className="h-3.5 w-3.5 text-[#53FC18]" />
            <span className="text-[#F4F7F6]">100% Gratuito no Beta Aberto</span>
            <span className="text-white/20">•</span>
            <span className="text-emerald-300">Publicação &amp; Analytics TikTok Integrados</span>
          </div>

          <h1
            id="viral-radar-hero-heading"
            className="text-4xl font-semibold tracking-tight text-balance text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]"
          >
            Encontre, edite em{' '}
            <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-violet-400 bg-clip-text text-transparent">
              9:16 sem distorção
            </span>{' '}
            e publique no TikTok em segundos
          </h1>

          <p className={`${text.lead} max-w-2xl text-center`}>
            Monitore lives e clipes explosivos da Twitch e da Kick em tempo real, corte no Estúdio
            Vertical 9:16 com detecção de webcam por IA, publique direto no TikTok em 2º plano e
            acompanhe suas views reais no Analytics integrado.
          </p>

          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <Button
              href={getAuthHref('twitch')}
              onClick={(e) => startOAuthLogin('twitch', e)}
              variant="solid"
              className="px-5 py-2.5"
            >
              <SiTwitch className="h-4 w-4 text-violet-200" />
              Entrar com Twitch
            </Button>
            <Button
              href={getAuthHref('kick')}
              onClick={(e) => startOAuthLogin('kick', e)}
              variant="outline"
              className="px-5 py-2.5"
            >
              <SiKick className="h-4 w-4 text-[#53FC18]" />
              Entrar com Kick
            </Button>
          </div>
        </div>

        <ProductBentoPreview />
      </section>
    </div>
  );
}
