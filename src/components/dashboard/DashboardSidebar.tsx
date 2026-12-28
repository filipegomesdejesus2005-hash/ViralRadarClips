'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Flame,
  LayoutGrid,
  Link2,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Scissors,
  X,
  Zap
} from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import { StreamerAvatar } from './PlatformVisuals';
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
  onSelectChannel: (slug: string, platform: Platform) => void;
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
  onOpenKickSync,
  kickWebAutoSync = false
}: DashboardSidebarProps) {
  const [showAddKick, setShowAddKick] = useState(false);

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

  const liveCount = followedChannels.filter((c) => c.is_live).length;

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border-r border-white/[0.06] bg-[#0e0e11] text-zinc-100">
      {/* Cabeçalho minimalista */}
      <div className="flex h-[53px] shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <Link
          href="/dashboard"
          onClick={() => {
            onSelectTab('feed');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.08] text-white ring-1 ring-white/10">
            <Zap className="h-3.5 w-3.5 text-violet-400" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-white">
            Viral Radar
          </span>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navegação enxuta */}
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
                'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition cursor-pointer',
                active
                  ? 'bg-white/[0.08] text-white'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
              )}
            >
              <span className={active ? 'text-white' : 'text-zinc-500'}>{item.icon}</span>
              <span className="truncate">{item.label}</span>
              {item.id === 'live' && liveCount > 0 && (
                <span className="ml-auto font-mono text-[11px] tabular-nums text-zinc-400">
                  {liveCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Lista minimalista de canais seguidos */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-white/[0.05] pt-3">
        <div className="flex items-center justify-between px-4 pb-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Seguindo ({followedChannels.length})
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setShowAddKick((v) => !v)}
              title="Adicionar canal da Kick"
              aria-label="Adicionar canal da Kick"
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer',
                showAddKick
                  ? 'bg-white/10 text-white'
                  : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
              )}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            {onOpenKickSync && (
              <button
                type="button"
                onClick={() => {
                  onOpenKickSync();
                  onCloseMobile();
                }}
                title={
                  kickWebAutoSync
                    ? 'Auto-Sync da Kick ativo'
                    : 'Sincronizar canais seguidos na Kick'
                }
                aria-label="Sincronizar canais seguidos na Kick"
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-md transition cursor-pointer',
                  kickWebAutoSync
                    ? 'text-emerald-400 hover:bg-emerald-500/10'
                    : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
                )}
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Input sob demanda para adicionar canal da Kick */}
        {(showAddKick || followedChannels.length === 0) && (
          <form
            onSubmit={(e) => {
              onSubmitKickFollow(e);
              setShowAddKick(false);
            }}
            className="flex items-center gap-1.5 px-3 pb-2"
          >
            <input
              type="text"
              value={kickFollowInput}
              onChange={(e) => onChangeKickFollowInput(e.target.value)}
              placeholder="Adicionar canal Kick..."
              aria-label="Seguir canal da Kick"
              className="h-7 min-w-0 flex-1 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-white/25"
            />
            <button
              type="submit"
              disabled={kickFollowLoading}
              title="Adicionar"
              className="flex h-7 items-center justify-center rounded-md bg-white/10 px-2 text-xs font-medium text-white transition hover:bg-white/15 disabled:opacity-50 cursor-pointer"
            >
              OK
            </button>
          </form>
        )}

        {/* Lista de canais em linha única */}
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2 pb-3 [scrollbar-width:thin]">
          {followedChannels.length === 0 ? (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-zinc-500">
              {platformFilter === 'twitch'
                ? 'Conecte sua Twitch abaixo para listar seus canais.'
                : 'Adicione streamers da Kick acima ou conecte sua conta.'}
            </p>
          ) : (
            followedChannels.map((ch) => {
              const slug = ch.slug || ch.login || '';
              const key = `${ch.platform}:${slug}`;
              const isSelected = activeFollowedKey === key;
              const isKick = ch.platform === 'kick';

              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onSelectChannel(slug, ch.platform);
                    onCloseMobile();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectChannel(slug, ch.platform);
                      onCloseMobile();
                    }
                  }}
                  className={cn(
                    'group relative flex h-8 items-center gap-2.5 rounded-lg px-2 transition cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-white/25',
                    isSelected ? 'bg-white/[0.08] text-white' : 'hover:bg-white/[0.04]'
                  )}
                >
                  <StreamerAvatar
                    src={ch.avatar}
                    name={ch.name}
                    platform={ch.platform}
                    size="sm"
                    offline={!ch.is_live}
                    ringClassName="ring-[#0e0e11]"
                  />

                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-xs font-medium',
                      ch.is_live ? 'text-zinc-200' : 'text-zinc-500'
                    )}
                  >
                    {ch.name}
                  </span>

                  <div
                    className={cn(
                      'shrink-0 text-right',
                      isKick && 'group-hover:opacity-0 group-focus-within:opacity-0'
                    )}
                  >
                    {ch.is_live && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-zinc-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                        {formatCompactNumber(ch.viewer_count)}
                      </span>
                    )}
                  </div>

                  {isKick && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnfollowKick(slug);
                      }}
                      title="Remover canal"
                      aria-label={`Deixar de seguir ${ch.name}`}
                      className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-zinc-200 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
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

      {/* Rodapé discreto de contas */}
      <div className="shrink-0 space-y-1.5 border-t border-white/[0.06] p-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          {twitchUser ? (
            <div className="flex h-8 items-center justify-between gap-1 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <SiTwitch className="h-3 w-3 shrink-0 text-[#9146ff]" />
                <span className="truncate text-[11px] font-medium text-zinc-200">
                  {twitchUser.display_name}
                </span>
              </div>
              <button
                type="button"
                onClick={onDisconnectTwitch}
                title="Desconectar Twitch"
                aria-label="Desconectar Twitch"
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <a
              href="/auth/twitch"
              className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"
            >
              <SiTwitch className="h-3 w-3 text-[#9146ff]" />
              Twitch
            </a>
          )}

          {kickSession.authenticated && kickSession.user ? (
            <div className="flex h-8 items-center justify-between gap-1 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <SiKick className="h-3 w-3 shrink-0 text-[#53fc18]" />
                <span className="truncate text-[11px] font-medium text-zinc-200">
                  {kickSession.user.name || kickSession.user.username}
                </span>
              </div>
              <button
                type="button"
                onClick={onDisconnectKick}
                title="Desconectar Kick"
                aria-label="Desconectar Kick"
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <a
              href="/auth/kick"
              className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"
            >
              <SiKick className="h-3 w-3 text-[#53fc18]" />
              Kick
            </a>
          )}
        </div>

        <button
          type="button"
          id="global-logout-btn"
          onClick={onGlobalLogout}
          className="flex h-7 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium text-zinc-500 transition hover:bg-white/[0.04] hover:text-zinc-300 cursor-pointer"
        >
          <LogOut className="h-3 w-3" />
          Sair
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden overflow-hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-dvh lg:w-56 lg:flex-col">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 flex h-dvh w-60 max-w-[82vw] flex-col overflow-hidden shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
