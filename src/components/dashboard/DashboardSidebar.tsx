'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  ChevronRight,
  Flame,
  LayoutGrid,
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

export type DashboardSectionTab = 'feed' | 'live' | 'clips' | 'my-clips' | 'integrations';

interface DashboardSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeTab: DashboardSectionTab;
  onSelectTab: (tab: DashboardSectionTab) => void;
  platformFilter: PlatformFilter;
  onChangePlatformFilter: (filter: PlatformFilter) => void;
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

export function DashboardSidebar({
  mobileOpen,
  onCloseMobile,
  activeTab,
  onSelectTab,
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

  const navItems: Array<{
    id: DashboardSectionTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'feed', label: 'Visão Geral', icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'live', label: 'Ao Vivo', icon: <Radio className="h-4 w-4" /> },
    { id: 'clips', label: 'Clipes', icon: <Flame className="h-4 w-4" /> },
    { id: 'my-clips', label: 'Meus Clipes', icon: <Scissors className="h-4 w-4" /> },
    { id: 'integrations', label: 'Integrações', icon: <Link2 className="h-4 w-4" /> }
  ];

  const kickDisplayName =
    kickSession.authenticated && kickSession.user
      ? kickSession.user.name || kickSession.user.username
      : null;

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border-r border-white/[0.06] bg-[#0E1312]/95 text-zinc-100 backdrop-blur-md">
      {/* Marca Viral Radar com destaque sutil violeta/esmeralda */}
      <div className="flex h-[54px] shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <Link
          href="/dashboard"
          onClick={() => {
            onSelectTab('feed');
            onCloseMobile();
          }}
          className="group flex items-center gap-2.5"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-purple-400/30 bg-gradient-to-br from-purple-500/20 to-emerald-500/15 text-emerald-300 shadow-[0_0_18px_rgba(124,58,237,0.18)] transition group-hover:border-emerald-400/40">
            <Zap className="h-3.5 w-3.5 fill-emerald-300/20" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-white">
            Viral Radar
          </span>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-[#141B19] hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Menu principal */}
      <nav className="shrink-0 space-y-0.5 px-2.5 py-3">
        {navItems.map((item) => {
          const active = activeTab === item.id && !activeFollowedKey;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={cn(
                'relative flex h-8.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition cursor-pointer',
                active
                  ? 'bg-[#141B19] text-white ring-1 ring-purple-500/30 shadow-[0_0_16px_rgba(124,58,237,0.12)]'
                  : 'text-zinc-400 hover:bg-[#141B19]/75 hover:text-zinc-100'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 left-0 w-0.5 rounded-r-full bg-[#8B5CF6]"
                />
              )}
              <span className={active ? 'text-[#A78BFA]' : 'text-zinc-500'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
              {item.id === 'live' && liveCount > 0 && (
                <span className="ml-auto inline-flex items-center gap-1 rounded-md border border-white/[0.06] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-zinc-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                  {liveCount}
                </span>
              )}
            </button>
          );
        })}

        <Link
          href="/analytics"
          onClick={onCloseMobile}
          className="relative flex h-8.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-400 transition hover:bg-[#141B19]/75 hover:text-zinc-100"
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
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Seguindo
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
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
                  ? 'bg-[#141B19] text-white ring-1 ring-purple-400/30'
                  : 'text-zinc-400 hover:bg-[#141B19] hover:text-white'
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
                  : 'text-zinc-400 hover:bg-[#141B19] hover:text-white'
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
                className="h-7.5 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#070B0A] px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-emerald-400/35"
              />
              <button
                type="submit"
                disabled={kickFollowLoading}
                title="Adicionar"
                className="flex h-7.5 items-center justify-center rounded-lg border border-purple-400/30 bg-[#7C3AED] px-2.5 text-xs font-medium text-white transition hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer"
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
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/20 bg-emerald-500/10 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 cursor-pointer"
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
            <p className="px-2.5 py-4 text-xs leading-relaxed text-zinc-400">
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
                    'group relative flex h-8.5 items-center gap-2.5 rounded-lg px-2 transition cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-purple-400/40',
                    isSelected
                      ? 'bg-[#141B19] text-white ring-1 ring-purple-500/30'
                      : 'hover:bg-[#141B19]/80'
                  )}
                >
                  <StreamerAvatar
                    src={ch.avatar}
                    name={ch.name}
                    platform={ch.platform}
                    platforms={group.platforms}
                    size="sm"
                    offline={!group.is_live}
                    ringClassName="ring-[#0E1312]"
                  />

                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-xs font-medium transition-colors',
                      group.is_live
                        ? 'text-zinc-100 group-hover:text-white'
                        : 'text-zinc-300/70 group-hover:text-zinc-100'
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
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums text-zinc-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                        {formatCompactNumber(group.total_viewer_count)}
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
                      className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100 focus:opacity-100 cursor-pointer"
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
      <div className="shrink-0 border-t border-white/[0.06] bg-[#0A0E0D] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Contas conectadas
          </span>
          <button
            type="button"
            onClick={() => {
              onSelectTab('integrations');
              onCloseMobile();
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-300/90 transition hover:text-emerald-200 cursor-pointer"
          >
            Integrações
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        <div className="space-y-1.5">
          {twitchUser ? (
            <div className="group flex h-8 items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2.5 transition hover:border-purple-400/25">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-purple-500/15 text-purple-300">
                  <SiTwitch className="h-2.5 w-2.5" />
                </span>
                <span
                  title={twitchUser.display_name}
                  className="truncate text-xs font-medium text-zinc-200"
                >
                  {twitchUser.display_name}
                </span>
              </div>
              <div className="flex shrink-0 items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)] group-hover:hidden" />
                <button
                  type="button"
                  onClick={onDisconnectTwitch}
                  title="Desconectar Twitch"
                  aria-label="Desconectar Twitch"
                  className="hidden text-[11px] font-medium text-zinc-400 hover:text-rose-300 group-hover:inline cursor-pointer"
                >
                  Desconectar
                </button>
              </div>
            </div>
          ) : (
            <a
              href="/auth/twitch"
              className="flex h-8 w-full items-center justify-between rounded-lg border border-purple-500/25 bg-purple-500/10 px-2.5 text-xs font-medium text-purple-200 transition hover:bg-purple-500/20 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <SiTwitch className="h-3 w-3 text-purple-300" />
                Conectar Twitch
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-70" />
            </a>
          )}

          {kickDisplayName ? (
            <div className="group flex h-8 items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2.5 transition hover:border-emerald-400/25">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded bg-emerald-500/15 text-emerald-300">
                  <SiKick className="h-2.5 w-2.5" />
                </span>
                <span
                  title={kickDisplayName}
                  className="truncate text-xs font-medium text-zinc-200"
                >
                  {kickDisplayName}
                </span>
              </div>
              <div className="flex shrink-0 items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)] group-hover:hidden" />
                <button
                  type="button"
                  onClick={onDisconnectKick}
                  title="Desconectar Kick"
                  aria-label="Desconectar Kick"
                  className="hidden text-[11px] font-medium text-zinc-400 hover:text-rose-300 group-hover:inline cursor-pointer"
                >
                  Desconectar
                </button>
              </div>
            </div>
          ) : (
            <a
              href="/auth/kick"
              className="flex h-8 w-full items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20 hover:text-white"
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
          className="mt-2 flex h-7 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium text-zinc-500 transition hover:bg-[#141B19] hover:text-zinc-200 cursor-pointer"
        >
          <LogOut className="h-3 w-3" />
          Encerrar sessão
        </button>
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
