'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Zap,
  Radio,
  Flame,
  Smartphone,
  Compass,
  ArrowUpRight,
  X,
  TrendingUp,
  Layers,
  Sparkles
} from 'lucide-react';
import { BackgroundBeams } from '@/components/ui/background-beams';
import { BentoGrid, BentoGridItem } from '@/components/ui/bento-grid';
import type { AuthStatus } from '@/types/radar';

export function LandingPage() {
  const [mounted, setMounted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [heroPlatform, setHeroPlatform] = useState<'kick' | 'twitch'>('kick');
  const [heroChannel, setHeroChannel] = useState('');
  const [heroLoading, setHeroLoading] = useState(false);

  const [modalPlatform, setModalPlatform] = useState<'kick' | 'twitch'>('kick');
  const [modalChannel, setModalChannel] = useState('');
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    setMounted(true);
    const params = new URLSearchParams(window.location.search);
    if (params.get('kick_auth_error') === 'not_configured') {
      setAlertMessage(
        'OAuth da Kick não configurado no .env. Você pode entrar usando Twitch ou o acesso rápido.'
      );
    } else if (params.has('kick_auth_error')) {
      setAlertMessage(
        `Erro ao conectar com a Kick (${params.get('kick_auth_error')}). Tente novamente.`
      );
    } else if (params.has('auth_error')) {
      setAlertMessage(
        `Erro ao conectar com a Twitch (${params.get('auth_error')}). Tente novamente.`
      );
    }

    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data: AuthStatus) => {
        if (data.authenticated) {
          setIsAuthenticated(true);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && authModalOpen) {
        setAuthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen]);

  function openModal(prefillChannel = '', prefillPlatform: 'kick' | 'twitch' = 'kick') {
    if (prefillChannel) setModalChannel(prefillChannel);
    setModalPlatform(prefillPlatform);
    setAuthModalOpen(true);
  }

  async function executeQuickLogin(username: string, platform: 'kick' | 'twitch') {
    const res = await fetch('/api/auth/quick-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, platform })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Falha ao iniciar sessão.');
    }
    window.location.href = data.redirectTo || '/dashboard';
  }

  async function handleHeroSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = heroChannel.trim();
    if (!trimmed) {
      openModal('', heroPlatform);
      return;
    }

    setHeroLoading(true);
    setAlertMessage(null);
    try {
      await executeQuickLogin(trimmed, heroPlatform);
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : 'Erro ao entrar');
      setHeroLoading(false);
    }
  }

  async function handleModalQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    setModalLoading(true);
    setAlertMessage(null);
    try {
      await executeQuickLogin(modalChannel.trim(), modalPlatform);
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : 'Erro ao entrar');
      setModalLoading(false);
    }
  }

  const bentoItems = [
    {
      title: 'Radar Multiplataforma (Twitch + Kick)',
      description:
        'Acompanhe lives simultâneas, veja quem está ao vivo agora e adicione canais da Kick manualmente pelo nome.',
      icon: <Radio className="h-5 w-5 text-[#8b5cf6]" />,
      className: 'md:col-span-2 bg-[#181b24]/85 border-white/10 hover:border-[#8b5cf6]/50',
      header: (
        <div className="flex flex-1 w-full h-full min-h-[7rem] rounded-xl bg-gradient-to-br from-[#0b0d13] via-[#11131a] to-[#181b24] border border-white/[0.06] p-4 flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8b5cf6]/20 border border-[#8b5cf6]/40 px-2.5 py-0.5 text-[11px] font-bold text-[#c4b5fd]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#8b5cf6]" /> TWITCH LIVE
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#22c55e]/15 border border-[#22c55e]/40 px-2.5 py-0.5 text-[11px] font-bold text-[#4ade80]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" /> KICK LIVE
              </span>
            </div>
            <span className="font-mono text-[11px] text-rose-400 font-semibold">● AO VIVO AGORA</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-3">
            <div className="rounded-lg bg-[#11131a]/90 border border-white/5 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 truncate">Gaules</span>
              <span className="font-mono text-[11px] text-slate-400">42.3k</span>
            </div>
            <div className="rounded-lg bg-[#11131a]/90 border border-white/5 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 truncate">xQc</span>
              <span className="font-mono text-[11px] text-[#4ade80]">31.8k</span>
            </div>
          </div>
        </div>
      )
    },
    {
      title: 'Filtro de Relevância Viral',
      description:
        'Ordene clipes por Views/hora, janela de tempo (24h, 7 dias) e atualizações automáticas a cada 60 segundos.',
      icon: <Flame className="h-5 w-5 text-[#22c55e]" />,
      className: 'md:col-span-1 bg-[#181b24]/85 border-white/10 hover:border-[#22c55e]/50',
      header: (
        <div className="flex flex-1 w-full h-full min-h-[7rem] rounded-xl bg-gradient-to-br from-[#0b0d13] to-[#181b24] border border-white/[0.06] p-4 flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#22c55e]/15 border border-[#22c55e]/35 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#4ade80]">
              <TrendingUp className="h-3 w-3" /> +2.480 views/h
            </span>
            <span className="font-mono text-[11px] text-slate-400">60s sync</span>
          </div>
          <div className="flex items-end gap-1.5 h-12 mt-2">
            {[28, 42, 38, 64, 58, 86, 100].map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className="flex-1 rounded-t bg-gradient-to-t from-[#8b5cf6]/40 to-[#22c55e]/80"
              />
            ))}
          </div>
        </div>
      )
    },
    {
      title: 'Editor Vertical 9:16 Integrado',
      description:
        'Transforme vídeos horizontais em verticais sem precisar baixar programas pesados, com layouts divididos (gameplay + facecam) e enquadramento ajustável.',
      icon: <Smartphone className="h-5 w-5 text-[#8b5cf6]" />,
      className:
        'md:col-span-1 bg-gradient-to-b from-[#181b24]/95 to-[#8b5cf6]/[0.08] border-[#8b5cf6]/35 hover:border-[#8b5cf6]/70',
      header: (
        <div
          id="editor-9-16"
          className="flex flex-1 w-full h-full min-h-[7rem] rounded-xl bg-[#0b0d13] border border-white/[0.06] p-3 items-center justify-center gap-3"
        >
          <div className="w-24 aspect-video rounded-md border border-white/15 bg-[#11131a] relative p-1">
            <div className="w-6 h-4 rounded-sm border border-[#8b5cf6] bg-[#8b5cf6]/25" />
            <div className="mt-1 w-full h-5 rounded-sm border border-dashed border-[#22c55e] bg-[#22c55e]/10" />
          </div>
          <span className="text-xs font-mono text-slate-400">→</span>
          <div className="w-11 h-20 rounded-lg border-2 border-[#8b5cf6]/60 bg-[#11131a] p-1 flex flex-col gap-0.5 shadow-[0_0_18px_rgba(139,92,246,0.25)]">
            <div className="h-5 rounded-sm bg-[#8b5cf6]/35 border border-[#8b5cf6]/60" />
            <div className="flex-1 rounded-sm bg-[#22c55e]/20 border border-[#22c55e]/40" />
          </div>
        </div>
      )
    },
    {
      title: 'Feed Personalizado + Descoberta',
      description:
        'Alterne facilmente entre os canais que você já acompanha e o Feed Geral para encontrar novas tendências.',
      icon: <Compass className="h-5 w-5 text-[#22c55e]" />,
      className: 'md:col-span-2 bg-[#181b24]/85 border-white/10 hover:border-[#22c55e]/50',
      header: (
        <div className="flex flex-1 w-full h-full min-h-[7rem] rounded-xl bg-gradient-to-br from-[#0b0d13] via-[#11131a] to-[#181b24] border border-white/[0.06] p-4 flex-col justify-between">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="inline-flex rounded-lg bg-[#0b0d13] border border-white/10 p-0.5 text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-md bg-[#8b5cf6]/25 text-white">Feed Geral</span>
              <span className="px-2.5 py-1 text-slate-400">Twitch</span>
              <span className="px-2.5 py-1 text-[#4ade80]">Kick</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
              <Layers className="h-3.5 w-3.5 text-[#8b5cf6]" /> Deduplicado &amp; em tempo real
            </span>
          </div>
          <div className="flex items-center gap-2 mt-3 overflow-hidden">
            {['Gaules', 'Casimito', 'xQc', 'Coringa', 'Paulinho'].map((name) => (
              <span
                key={name}
                className="shrink-0 rounded-full bg-[#11131a] border border-white/10 px-3 py-1 text-xs font-medium text-slate-200"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      )
    }
  ];

  return (
    <div className="min-h-screen bg-[#0b0d13] text-slate-50 flex flex-col">
      {/* 1. Navbar Superior Fixa */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0b0d13]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#8b5cf6] to-[#22c55e] text-[#07110b] shadow-[0_0_20px_rgba(139,92,246,0.35)]">
              <Zap className="h-4 w-4 fill-current" />
            </span>
            <span style={{ fontFamily: 'var(--font-jakarta)' }}>Viral Radar</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a href="#como-funciona" className="hover:text-white transition-colors">
              Como Funciona
            </a>
            <a href="#recursos" className="hover:text-white transition-colors">
              Recursos
            </a>
            <a href="#editor-9-16" className="hover:text-white transition-colors">
              Editor 9:16
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#8b5cf6] to-[#22c55e] px-4 py-2 text-sm font-extrabold text-[#07110b] shadow-lg shadow-[#8b5cf6]/25 hover:brightness-105 transition"
              >
                Ir para o Dashboard <ArrowUpRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openModal('', heroPlatform)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-[#181b24] hover:text-white transition"
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => openModal('', heroPlatform)}
                  className="rounded-xl bg-gradient-to-r from-[#8b5cf6] to-[#22c55e] px-4 py-2 text-sm font-extrabold text-[#07110b] shadow-lg shadow-[#8b5cf6]/25 hover:brightness-105 transition"
                >
                  Começar Agora
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {alertMessage && (
          <div className="mx-auto mt-4 max-w-3xl px-4">
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">
              {alertMessage}
            </div>
          </div>
        )}

        {/* 2. Hero Section com Aceternity Background Beams */}
        <section className="relative flex flex-col items-center justify-center overflow-hidden bg-[#0b0d13] px-5 pt-20 pb-24 md:pt-28 md:pb-28">
          <div className="pointer-events-none absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-[#8b5cf6]/20 blur-[130px]" />
          <div className="pointer-events-none absolute -top-16 right-1/4 h-80 w-80 rounded-full bg-[#22c55e]/15 blur-[130px]" />

          {mounted && <BackgroundBeams className="opacity-75" />}

          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#8b5cf6]/40 bg-[#181b24]/90 px-4 py-1.5 text-xs sm:text-sm font-semibold text-slate-200 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-[#22c55e]" />
              <span>⚡ Feito para criadores e clipadores que querem sair na frente</span>
            </div>

            <h1
              className="mx-auto max-w-4xl text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.1] text-white"
              style={{ fontFamily: 'var(--font-jakarta)' }}
            >
              De lives ao vivo a{' '}
              <span className="bg-gradient-to-r from-[#8b5cf6] via-[#a78bfa] to-[#22c55e] bg-clip-text text-transparent">
                clipes virais
              </span>{' '}
              prontos para postar — em questão de minutos.
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg text-slate-400 leading-relaxed">
              Monitore streamers da Twitch e Kick em tempo real, descubra os momentos que estão
              explodindo antes de saturarem e edite no formato vertical 9:16 direto no navegador.
            </p>

            {/* Caixa de Ação Rápida */}
            <form
              onSubmit={handleHeroSubmit}
              className="mx-auto mt-9 flex max-w-3xl flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-white/15 bg-[#181b24]/90 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl"
            >
              <div className="flex flex-1 items-center gap-2 min-w-0">
                <select
                  value={heroPlatform}
                  onChange={(e) => setHeroPlatform(e.target.value as 'kick' | 'twitch')}
                  aria-label="Plataforma inicial"
                  className="h-11 rounded-xl border border-white/10 bg-[#11131a] px-3 text-sm font-semibold text-slate-100 outline-none focus:border-[#8b5cf6]"
                >
                  <option value="kick">🟢 Kick</option>
                  <option value="twitch">🟣 Twitch</option>
                </select>
                <input
                  type="text"
                  value={heroChannel}
                  onChange={(e) => setHeroChannel(e.target.value)}
                  placeholder="Digite o nome de um canal (ex: xqc, gaules)"
                  className="h-11 w-full min-w-0 bg-transparent px-3 text-sm sm:text-base text-white placeholder:text-slate-500 outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={heroLoading}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#8b5cf6] via-[#6366f1] to-[#22c55e] px-5 text-sm font-bold text-white shadow-lg shadow-[#8b5cf6]/30 hover:brightness-110 transition disabled:opacity-60 cursor-pointer"
              >
                {heroLoading ? 'Conectando...' : 'Conectar Conta e Acessar Radar ↗'}
              </button>
            </form>

            <p className="mt-3 text-xs sm:text-sm text-slate-500">
              Acesso imediato ao radar de canais seguidos e feed viral após o login.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <a
                href="/auth/twitch"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#181b24] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-[#8b5cf6] transition"
              >
                🟣 Entrar com Twitch
              </a>
              <a
                href="/auth/kick"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#181b24] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-[#22c55e] transition"
              >
                🟢 Entrar com Kick
              </a>
            </div>
          </div>
        </section>

        {/* 3. Como Funciona em 3 Passos Simples */}
        <section id="como-funciona" className="border-t border-white/[0.06] bg-[#11131a]/60 px-5 py-20">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <span className="font-mono text-xs font-bold tracking-widest text-[#22c55e]">
                COMO FUNCIONA
              </span>
              <h2
                className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-white"
                style={{ fontFamily: 'var(--font-jakarta)' }}
              >
                Como Funciona em 3 Passos Simples
              </h2>
              <p className="mt-3 text-slate-400">
                Do primeiro clique até o vídeo vertical pronto em menos de 2 minutos.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <article className="rounded-2xl border border-white/10 bg-[#181b24]/80 p-7 transition hover:-translate-y-1 hover:border-[#8b5cf6]/50">
                <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#8b5cf6]/40 bg-gradient-to-br from-[#8b5cf6]/25 to-[#22c55e]/20 font-mono text-sm font-extrabold text-[#ddd6fe]">
                  01
                </div>
                <h3 className="text-lg font-bold text-white leading-snug">
                  Conecte suas plataformas (30 segundos)
                </h3>
                <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
                  Faça login rápido com sua conta da Twitch ou adicione seus canais favoritos da Kick
                  em um clique.
                </p>
              </article>

              <article className="rounded-2xl border border-white/10 bg-[#181b24]/80 p-7 transition hover:-translate-y-1 hover:border-[#22c55e]/50">
                <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#22c55e]/40 bg-gradient-to-br from-[#22c55e]/20 to-[#8b5cf6]/20 font-mono text-sm font-extrabold text-[#bbf7d0]">
                  02
                </div>
                <h3 className="text-lg font-bold text-white leading-snug">
                  Identifique o hype em tempo real
                </h3>
                <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
                  O radar filtra automaticamente transmissões ao vivo e clipes por taxa de crescimento
                  (views/hora) e prioriza quem você segue.
                </p>
              </article>

              <article className="rounded-2xl border border-white/10 bg-[#181b24]/80 p-7 transition hover:-translate-y-1 hover:border-[#8b5cf6]/50">
                <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#8b5cf6]/40 bg-gradient-to-br from-[#8b5cf6]/25 to-[#22c55e]/20 font-mono text-sm font-extrabold text-[#ddd6fe]">
                  03
                </div>
                <h3 className="text-lg font-bold text-white leading-snug">
                  Corte em 9:16 e baixe pronto
                </h3>
                <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
                  Abra qualquer clipe no editor vertical integrado, ajuste a webcam e a gameplay com
                  detecção inteligente e exporte pronto para TikTok, Reels e Shorts.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 4. Tudo o que você precisa em um só lugar (Aceternity BentoGrid) */}
        <section id="recursos" className="px-5 py-20">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <span className="font-mono text-xs font-bold tracking-widest text-[#22c55e]">
                RECURSOS DO PAINEL
              </span>
              <h2
                className="mt-2 text-2xl sm:text-4xl font-extrabold tracking-tight text-white"
                style={{ fontFamily: 'var(--font-jakarta)' }}
              >
                Tudo o que você precisa em um só lugar
              </h2>
              <p className="mt-3 text-slate-400">
                Ferramentas reais projetadas para capturar tendências antes da concorrência.
              </p>
            </div>

            <BentoGrid className="max-w-6xl md:auto-rows-[20rem]">
              {bentoItems.map((item, i) => (
                <BentoGridItem
                  key={i}
                  title={item.title}
                  description={item.description}
                  header={item.header}
                  icon={item.icon}
                  className={item.className}
                />
              ))}
            </BentoGrid>
          </div>
        </section>

        {/* 5. Chamada Final (CTA Footer) */}
        <section className="px-5 pt-4 pb-20">
          <div className="mx-auto max-w-5xl rounded-3xl border border-[#8b5cf6]/35 bg-gradient-to-br from-[#8b5cf6]/15 via-[#181b24] to-[#22c55e]/15 p-10 sm:p-14 text-center shadow-2xl">
            <h2
              className="mx-auto max-w-2xl text-2xl sm:text-4xl font-extrabold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-jakarta)' }}
            >
              Pare de perder horas procurando momentos bons manualmente.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-slate-400">
              Conecte sua conta e acesse o radar completo de lives e clipes virais agora mesmo.
            </p>
            <button
              type="button"
              onClick={() => openModal('', heroPlatform)}
              className="mt-8 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8b5cf6] to-[#22c55e] px-8 py-4 text-base font-extrabold text-[#07110b] shadow-xl shadow-[#8b5cf6]/30 hover:-translate-y-0.5 hover:brightness-105 transition cursor-pointer"
            >
              Entrar no Viral Radar <ArrowUpRight className="h-5 w-5" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] bg-[#11131a] px-5 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-sm text-slate-400">
          <span>
            ⚡ <strong className="text-white">Viral Radar</strong> — Twitch &amp; Kick Clip Intelligence
          </span>
          <span className="text-slate-500">Editor Vertical 9:16 integrado no navegador</span>
        </div>
      </footer>

      {/* Modal de Autenticação */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false);
          }}
        >
          <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#181b24] p-7 shadow-2xl">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Fechar modal"
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#11131a] text-slate-400 hover:bg-rose-500 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="text-center mb-6">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#a78bfa]">
                ⚡ Viral Radar
              </span>
              <h2 className="mt-1.5 text-2xl font-extrabold text-white">Acesse o Painel</h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Conecte sua conta da Twitch, da Kick ou entre com acesso rápido.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <a
                href="/auth/twitch"
                className="flex items-center justify-between rounded-xl bg-gradient-to-r from-[#8b5cf6] to-[#6d28d9] px-4 py-3 text-sm font-bold text-white hover:brightness-110 transition"
              >
                <span>🟣 Entrar com Twitch</span>
                <span className="font-mono text-[11px] opacity-85">OAuth Oficial</span>
              </a>
              <a
                href="/auth/kick"
                className="flex items-center justify-between rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] px-4 py-3 text-sm font-bold text-[#05200e] hover:brightness-110 transition"
              >
                <span>🟢 Entrar com Kick</span>
                <span className="font-mono text-[11px] opacity-85">OAuth 2.1 + PKCE</span>
              </a>
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
              <span className="h-px flex-1 bg-white/10" />
              <span>ou acesso direto ao painel</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={handleModalQuickSubmit} className="flex flex-col gap-3">
              <label htmlFor="modal-channel" className="text-xs font-semibold text-slate-400">
                Seu nome ou canal inicial (opcional)
              </label>
              <div className="flex gap-2">
                <select
                  value={modalPlatform}
                  onChange={(e) => setModalPlatform(e.target.value as 'kick' | 'twitch')}
                  className="h-11 rounded-xl border border-white/10 bg-[#0b0d13] px-3 text-sm text-white outline-none focus:border-[#8b5cf6]"
                >
                  <option value="kick">Kick</option>
                  <option value="twitch">Twitch</option>
                </select>
                <input
                  id="modal-channel"
                  type="text"
                  value={modalChannel}
                  onChange={(e) => setModalChannel(e.target.value)}
                  placeholder="ex: xqc, gaules"
                  className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0b0d13] px-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-[#8b5cf6]"
                />
              </div>
              <button
                type="submit"
                disabled={modalLoading}
                className="h-11 rounded-xl border border-white/15 bg-[#11131a] text-sm font-bold text-white hover:border-[#22c55e] hover:bg-[#22c55e]/10 transition cursor-pointer disabled:opacity-60"
              >
                {modalLoading ? 'Acessando painel...' : 'Acessar Dashboard (/dashboard) ↗'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
