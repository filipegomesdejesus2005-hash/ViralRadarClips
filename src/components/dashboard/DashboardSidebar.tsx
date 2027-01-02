'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  Flame,
  Link2,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Scissors,
  Sparkles,
  X,
  Zap
} from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  StreamerAvatar,
  groupFollowedChannelsForDisplay,
  type GroupedFollowedChannel
} from './PlatformVisuals';
import type {
  FollowedChannel,
  KickSessionState,
  Platform,
  PlatformFilter
} from '@/types/radar';

interface DashboardSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  platformFilter: PlatformFilter;
  followedChannels: FollowedChannel[];
  activeFollowedKey: string | null;
  onSelectChannel: (
    slug: string,
    platform: Platform | 'both',
    groupKey?: string,
    group?: GroupedFollowedChannel
  ) => void;
  kickFollowInput: string;
  onChangeKickFollowInput: (val: string) => void;
  kickFollowLoading: boolean;
  onSubmitKickFollow: (e: React.FormEvent) => void;
  onUnfollowKick: (slug: string) => void;
  twitchUser: { display_name: string; profile_image_url: string } | null;
  kickSession: KickSessionState;
  onDisconnectTwitch: () => void;
  onDisconnectKick: () => void;
  onGlobalLogout: () => void;
  onRefreshFollowed?: () => void;
  isRefreshingFollowed?: boolean;
  onOpenKickSync?: () => void;
  kickWebAutoSync?: boolean;
}

const NAV_LINKS: Array<{
  href: string;
  label: string;
  icon: React.ReactNode;
  showLiveCount?: boolean;
}> = [
  { href: '/clipes', label: 'Clipes', icon: <Flame className="h-4 w-4" /> },
  { href: '/ao-vivo', label: 'Ao Vivo', icon: <Radio className="h-4 w-4" />, showLiveCount: true },
  { href: '/meus-clipes', label: 'Meus Clipes', icon: <Scissors className="h-4 w-4" /> },
  { href: '/integracoes', label: 'Integrações', icon: <Link2 className="h-4 w-4" /> }
];

export function DashboardSidebar({
  mobileOpen,
  onCloseMobile,
  platformFilter,
  followedChannels,
  activeFollowedKey,
  onSelectChannel,
  kickFollowInput,
  onChangeKickFollowInput,
  kickFollowLoading,
  onSubmitKickFollow,
  onUnfollowKick,
  twitchUser,
  kickSession,
  onDisconnectTwitch,
  onDisconnectKick,
  onGlobalLogout,
  onRefreshFollowed,
  isRefreshingFollowed = false,
  onOpenKickSync,
  kickWebAutoSync = false
}: DashboardSidebarProps) {
  const pathname = usePathname() || '/clipes';
  const [showAddKick, setShowAddKick] = useState(false);

  const allGroupedChannels = useMemo(
    () => groupFollowedChannelsForDisplay(followedChannels),
    [followedChannels]
  );

  const groupedChannels = useMemo(() => {
    if (platformFilter === 'multistream') {
      return allGroupedChannels.filter((g) => g.platforms.length > 1);
    }
    return allGroupedChannels;
  }, [allGroupedChannels, platformFilter]);

  const liveCount = useMemo(
    () => allGroupedChannels.filter((g) => g.is_live).length,
    [allGroupedChannels]
  );

  const kickDisplayName =
    kickSession.authenticated && kickSession.user
      ? kickSession.user.name || kickSession.user.username
      : null;

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border-r border-white/[0.06] bg-[#070B0A]/92 font-sans text-[#F4F7F6] backdrop-blur-xl">
      {/* Marca Viral Radar */}
      <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <Link
          href="/clipes"
          onClick={onCloseMobile}
          className="group flex items-center gap-2.5"
        >
          <span className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/25 via-violet-500/10 to-emerald-500/20 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.16)] transition group-hover:border-emerald-400/40">
            <Zap className="h-3.5 w-3.5 fill-emerald-300/25" />
          </span>
          <span className="font-sans text-[15px] font-semibold tracking-tight text-white">
            Viral Radar
          </span>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94A39F] transition hover:bg-white/5 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navegação entre telas independentes */}
      <nav className="shrink-0 space-y-1 px-2.5 py-3">
        {NAV_LINKS.map((item) => {
          const active =
            (pathname === item.href || pathname.startsWith(`${item.href}/`)) &&
            !activeFollowedKey;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              className={cn(
                'relative flex h-9 w-full items-center gap-2.5 rounded-xl border px-2.5 font-sans text-[13px] font-medium transition',
                active
                  ? 'border-violet-400/25 bg-gradient-to-r from-violet-500/15 to-emerald-500/5 text-white shadow-[0_8px_24px_-12px_rgba(124,58,237,0.35)]'
                  : 'border-transparent text-[#94A39F] hover:bg-white/[0.04] hover:text-[#F4F7F6]'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 left-0 w-0.5 rounded-r-full bg-gradient-to-b from-violet-400 to-emerald-400"
                />
              )}
              <span className={active ? 'text-[#A78BFA]' : 'text-[#647470]'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
              {item.showLiveCount && liveCount > 0 && (
                <span className="ml-auto inline-flex items-center rounded-md border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300">
                  {liveCount}
                </span>
              )}
            </Link>
          );
        })}

        <Link
          href="/analytics"
          onClick={onCloseMobile}
          className={cn(
            'relative flex h-9 w-full items-center gap-2.5 rounded-xl border px-2.5 font-sans text-[13px] font-medium transition',
            pathname.startsWith('/analytics') && !activeFollowedKey
              ? 'border-violet-400/25 bg-gradient-to-r from-violet-500/15 to-emerald-500/5 text-white shadow-[0_8px_24px_-12px_rgba(124,58,237,0.35)]'
              : 'border-transparent text-[#94A39F] hover:bg-white/[0.04] hover:text-[#F4F7F6]'
          )}
        >
          <span className="text-emerald-400">
            <BarChart3 className="h-4 w-4" />
          </span>
          <span className="truncate">Analytics TikTok</span>
        </Link>
      </nav>

      {/* Seção SEGUINDO (N) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-white/[0.06] pt-3">
        <div className="flex items-center justify-between px-3.5 pb-2">
          <div className="flex items-center gap-1.5">
            <span className="font-sans text-[11px] font-semibold uppercase tracking-wider text-[#94A39F]">
              Seguindo
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#647470]">
              ({groupedChannels.length})
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowAddKick((v) => !v)}
              title="Adicionar streamer / sincronizar canais da Kick"
              aria-label="Adicionar canal da Kick"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-lg p-1.5 transition cursor-pointer',
                showAddKick
                  ? 'bg-white/10 text-white ring-1 ring-violet-400/30'
                  : 'text-[#94A39F] hover:bg-white/5 hover:text-white'
              )}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (onRefreshFollowed) {
                  onRefreshFollowed();
                } else if (onOpenKickSync) {
                  onOpenKickSync();
                  onCloseMobile();
                }
              }}
              title="Recarregar lista de canais seguidos"
              aria-label="Recarregar canais seguidos"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-lg p-1.5 transition cursor-pointer',
                kickWebAutoSync
                  ? 'text-emerald-400 hover:bg-emerald-500/15'
                  : 'text-[#94A39F] hover:bg-white/5 hover:text-white'
              )}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isRefreshingFollowed && 'animate-spin')}
              />
            </button>
          </div>
        </div>

        {(showAddKick || followedChannels.length === 0) && (
          <div className="space-y-1.5 px-3 pb-2.5">
            <form
              onSubmit={(e) => {
                onSubmitKickFollow(e);
                setShowAddKick(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={kickFollowInput}
                onChange={(e) => onChangeKickFollowInput(e.target.value)}
                placeholder="Adicionar canal Kick..."
                aria-label="Seguir canal da Kick"
                className="h-7.5 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0C1211] px-2.5 font-sans text-xs text-[#F4F7F6] placeholder:text-[#647470] outline-none transition focus:border-emerald-400/35"
              />
              <button
                type="submit"
                disabled={kickFollowLoading}
                title="Adicionar"
                className="flex h-7.5 items-center justify-center rounded-lg border border-violet-400/30 bg-[#7C3AED] px-2.5 font-sans text-xs font-medium text-white transition hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
              >
                OK
              </button>
            </form>
            {onOpenKickSync && (
              <button
                type="button"
                onClick={() => {
                  onOpenKickSync();
                  onCloseMobile();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/20 bg-emerald-500/10 py-1 font-sans text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                {kickWebAutoSync
                  ? 'Auto-Sync da Kick ativo (gerenciar)'
                  : 'Importar / Auto-Sync canais da Kick'}
              </button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2 pb-3 [scrollbar-width:thin]">
          {groupedChannels.length === 0 ? (
            <p className="px-2.5 py-4 font-sans text-xs leading-relaxed text-[#94A39F]">
              {platformFilter === 'multistream'
                ? 'Nenhum streamer seguido está vinculado simultaneamente na Twitch e Kick.'
                : platformFilter === 'twitch'
                  ? 'Conecte sua Twitch abaixo para listar seus canais.'
                  : 'Adicione streamers da Kick acima ou conecte sua conta.'}
            </p>
          ) : (
            groupedChannels.map((group) => {
              const ch = group.primary;
              const primarySlug = ch.slug || ch.login || '';
              const kickChannel = group.byPlatform.kick;
              const twitchChannel = group.byPlatform.twitch;
              const kickSlug = kickChannel?.slug || kickChannel?.login || '';
              const isMulti = group.platforms.length > 1;
              const isSelected =
                activeFollowedKey === group.key ||
                (twitchChannel &&
                  activeFollowedKey === `twitch:${twitchChannel.slug || twitchChannel.login}`) ||
                (kickChannel && activeFollowedKey === `kick:${kickSlug}`);

              const livePlatforms = group.platforms.filter(
                (plat) => group.byPlatform[plat]?.is_live
              );

              const tooltipParts: string[] = [];
              if (isMulti) {
                if (twitchChannel) {
                  tooltipParts.push(
                    `Twitch: ${
                      twitchChannel.is_live
                        ? `${formatCompactNumber(twitchChannel.viewer_count)} ao vivo`
                        : 'offline'
                    }`
                  );
                }
                if (kickChannel) {
                  tooltipParts.push(
                    `Kick: ${
                      kickChannel.is_live
                        ? `${formatCompactNumber(kickChannel.viewer_count)} ao vivo`
                        : 'offline'
                    }`
                  );
                }
              } else {
                tooltipParts.push(
                  `${ch.platform === 'kick' ? 'Kick' : 'Twitch'} • ${
                    group.is_live
                      ? `${formatCompactNumber(group.total_viewer_count)} espectadores`
                      : 'Offline'
                  }`
                );
              }

              return (
                <div
                  key={group.key}
                  role="button"
                  tabIndex={0}
                  title={`${ch.name} — ${tooltipParts.join(' · ')}`}
                  onClick={() => {
                    onSelectChannel(
                      primarySlug,
                      isMulti ? 'both' : ch.platform,
                      group.key,
                      group
                    );
                    onCloseMobile();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectChannel(
                        primarySlug,
                        isMulti ? 'both' : ch.platform,
                        group.key,
                        group
                      );
                      onCloseMobile();
                    }
                  }}
                  className={cn(
                    'group relative flex h-8.5 items-center gap-2.5 rounded-lg px-2 transition cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-violet-400/40',
                    isSelected
                      ? 'bg-[#0F1715] text-white ring-1 ring-violet-500/30'
                      : 'hover:bg-white/[0.04]'
                  )}
                >
                  <StreamerAvatar
                    src={ch.avatar}
                    name={ch.name}
                    platform={ch.platform}
                    platforms={group.platforms}
                    size="sm"
                    offline={!group.is_live}
                    ringClassName="ring-[#070B0A]"
                  />

                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate font-sans text-xs font-medium transition-colors',
                      group.is_live
                        ? 'text-[#F4F7F6] group-hover:text-white'
                        : 'text-[#94A39F]/80 group-hover:text-[#F4F7F6]'
                    )}
                  >
                    {ch.name}
                  </span>

                  <div
                    className={cn(
                      'shrink-0 text-right',
                      Boolean(kickChannel) && 'group-hover:opacity-0 group-focus-within:opacity-0'
                    )}
                  >
                    {group.is_live && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#F4F7F6]">
                        {/* Mini ponto(s) da plataforma ativa (sem repetir bolinhas vermelhas em toda linha) */}
                        <span className="inline-flex items-center gap-0.5">
                          {(livePlatforms.length > 0 ? livePlatforms : [ch.platform]).map(
                            (plat) => (
                              <span
                                key={plat}
                                className={cn(
                                  'h-1.5 w-1.5 rounded-full',
                                  plat === 'kick'
                                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)]'
                                    : 'bg-purple-400 shadow-[0_0_6px_rgba(167,139,250,0.55)]'
                                )}
                              />
                            )
                          )}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatCompactNumber(group.total_viewer_count)}
                        </span>
                      </span>
                    )}
                  </div>

                  {kickChannel && kickSlug && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnfollowKick(kickSlug);
                      }}
                      title={`Remover ${ch.name} da Kick`}
                      aria-label={`Deixar de seguir ${ch.name} na Kick`}
                      className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-md text-[#94A39F] opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Rodapé: CONTAS CONECTADAS + Encerrar sessão */}
      <div className="shrink-0 border-t border-white/[0.06] bg-[#070B0A] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-sans text-[10px] font-semibold uppercase tracking-wider text-[#647470]">
            Contas conectadas
          </span>
          <Link
            href="/integracoes"
            onClick={onCloseMobile}
            className="inline-flex items-center gap-0.5 font-sans text-[11px] font-medium text-emerald-300/90 transition hover:text-emerald-200"
          >
            Integrações
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="space-y-1.5">
          {twitchUser ? (
            <div className="group flex h-8 items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0C1211] px-2.5 transition hover:border-purple-400/25">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border border-purple-500/25 bg-purple-500/15 text-purple-300">
                  <SiTwitch className="h-2.5 w-2.5" />
                </span>
                <span
                  title={twitchUser.display_name}
                  className="truncate font-sans text-xs font-medium text-[#F4F7F6]"
                >
                  {twitchUser.display_name}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
                <button
                  type="button"
                  onClick={onDisconnectTwitch}
                  title="Desconectar Twitch"
                  aria-label="Desconectar Twitch"
                  className="rounded-md px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#94A39F] transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
                >
                  Sair
                </button>
              </div>
            </div>
          ) : (
            <a
              href="/auth/twitch?force_verify=1"
              className="flex h-8 w-full items-center justify-between rounded-xl border border-purple-500/25 bg-purple-500/15 px-2.5 font-sans text-xs font-medium text-purple-300 transition hover:bg-purple-500/25 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <SiTwitch className="h-3 w-3 text-purple-300" />
                Conectar Twitch
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-70" />
            </a>
          )}

          {kickDisplayName ? (
            <div className="group flex h-8 items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0C1211] px-2.5 transition hover:border-emerald-400/25">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border border-emerald-500/25 bg-emerald-500/15 text-emerald-300">
                  <SiKick className="h-2.5 w-2.5" />
                </span>
                <span
                  title={kickDisplayName}
                  className="truncate font-sans text-xs font-medium text-[#F4F7F6]"
                >
                  {kickDisplayName}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]" />
                <button
                  type="button"
                  onClick={onDisconnectKick}
                  title="Desconectar Kick"
                  aria-label="Desconectar Kick"
                  className="rounded-md px-1.5 py-0.5 font-sans text-[11px] font-medium text-[#94A39F] transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
                >
                  Sair
                </button>
              </div>
            </div>
          ) : (
            <a
              href="/auth/kick"
              className="flex h-8 w-full items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/15 px-2.5 font-sans text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <SiKick className="h-3 w-3 text-emerald-300" />
                Conectar Kick
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-70" />
            </a>
          )}
        </div>

        <button
          type="button"
          id="global-logout-btn"
          onClick={onGlobalLogout}
          title="Encerrar sessão atual e voltar para a tela de login do Viral Radar"
          className="mt-2.5 flex h-8.5 w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0C1211] px-2.5 font-sans text-xs font-medium text-[#D4DDD9] transition hover:border-violet-400/35 hover:bg-[#121A18] hover:text-white cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 text-emerald-300" />
          Voltar à tela de login
        </button>

        <Link
          href="/"
          onClick={onCloseMobile}
          className="mt-1.5 flex h-6.5 w-full items-center justify-center gap-1 rounded-lg font-sans text-[11px] font-medium text-[#647470] transition hover:text-[#D4DDD9]"
        >
          <ArrowLeft className="h-3 w-3" />
          Página inicial (manter sessão)
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden overflow-hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-dvh lg:w-60 lg:flex-col">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 flex h-dvh w-64 max-w-[84vw] flex-col overflow-hidden shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
