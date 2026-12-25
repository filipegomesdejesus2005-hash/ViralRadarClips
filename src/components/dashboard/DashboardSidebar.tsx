'use client';

import React from 'react';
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

const SIDEBAR_BG = 'bg-[#18181b]';
const SIDEBAR_RING = 'ring-[#18181b]';

export function DashboardSidebar({
  mobileOpen,
  onCloseMobile,
  activeTab,
  onSelectTab,
  platformFilter,
  onChangePlatformFilter,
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
  const navItems: Array<{
    id: DashboardSectionTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'feed', label: 'Feed Geral', icon: <LayoutGrid className="h-[18px] w-[18px]" /> },
    { id: 'live', label: 'Transmissões ao Vivo', icon: <Radio className="h-[18px] w-[18px]" /> },
    { id: 'clips', label: 'Clipes Virais', icon: <Flame className="h-[18px] w-[18px]" /> },
    { id: 'my-clips', label: 'Meus Clipes', icon: <Scissors className="h-[18px] w-[18px]" /> },
    { id: 'integrations', label: 'Integrações', icon: <Link2 className="h-[18px] w-[18px]" /> }
  ];

  const liveCount = followedChannels.filter((c) => c.is_live).length;

  const sidebarContent = (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border-r border-black/60 text-[#efeff1] shadow-[1px_0_0_rgba(255,255,255,0.04)]',
        SIDEBAR_BG
      )}
    >
      {/* Logo */}
      <div className="flex h-[50px] shrink-0 items-center justify-between px-3.5 shadow-[0_1px_0_rgba(0,0,0,0.6)]">
        <Link
          href="/dashboard"
          onClick={() => {
            onSelectTab('feed');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#9146ff] to-[#53fc18] text-black shadow-[0_0_18px_rgba(145,70,255,0.35)]">
            <Zap className="h-4 w-4 fill-current" />
          </span>
          <div className="leading-tight">
            <div className="text-[15px] font-extrabold tracking-tight text-white">
              Viral Radar
            </div>
            <div className="flex items-center gap-1 text-[11px] font-semibold text-[#adadb8]">
              <SiTwitch className="h-2.5 w-2.5 text-[#9146ff]" />
              Twitch
              <span className="text-[#53535f]">×</span>
              <SiKick className="h-2.5 w-2.5 text-[#53fc18]" />
              Kick
            </div>
          </div>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="flex h-8 w-8 items-center justify-center rounded-md text-[#adadb8] hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navegação */}
      <nav className="shrink-0 space-y-0.5 px-2 pt-3 pb-2">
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
                'relative flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-[13px] font-semibold transition cursor-pointer',
                active
                  ? 'bg-white/[0.08] text-white'
                  : 'text-[#adadb8] hover:bg-white/[0.05] hover:text-[#efeff1]'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-[#9146ff] to-[#53fc18]"
                />
              )}
              <span className={active ? 'text-white' : 'text-[#adadb8]'}>{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Canais Seguidos (estilo Twitch) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-2">
        <div className="flex items-center justify-between gap-2 px-3.5 pb-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-bold uppercase tracking-wide text-[#efeff1]">
              Canais Seguidos
            </span>
            {liveCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#eb0400]/15 px-1.5 text-[10px] font-bold tabular-nums text-[#ff6b6b]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#eb0400] animate-pulse" />
                {liveCount}
              </span>
            )}
          </div>
          {onOpenKickSync && (
            <button
              type="button"
              onClick={() => {
                onOpenKickSync();
                onCloseMobile();
              }}
              title={
                kickWebAutoSync
                  ? 'Auto-Sync da Kick ativo (clique para gerenciar)'
                  : 'Sincronizar canais que você segue na Kick'
              }
              aria-label="Sincronizar canais seguidos na Kick"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-md transition cursor-pointer',
                kickWebAutoSync
                  ? 'text-[#53fc18] hover:bg-[#53fc18]/10'
                  : 'text-[#adadb8] hover:bg-white/10 hover:text-white'
              )}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filtro de plataforma segmentado */}
        <div className="px-3.5 pb-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-md bg-[#0e0e10] p-1">
            {(['all', 'twitch', 'kick'] as const).map((tab) => {
              const active = platformFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangePlatformFilter(tab)}
                  className={cn(
                    'flex h-6 items-center justify-center gap-1 rounded text-[11px] font-bold transition cursor-pointer',
                    active
                      ? tab === 'kick'
                        ? 'bg-[#53fc18] text-black'
                        : tab === 'twitch'
                          ? 'bg-[#9146ff] text-white'
                          : 'bg-[#2f2f35] text-white'
                      : 'text-[#adadb8] hover:text-white'
                  )}
                >
                  {tab === 'twitch' && <SiTwitch className="h-2.5 w-2.5" />}
                  {tab === 'kick' && <SiKick className="h-2.5 w-2.5" />}
                  {tab === 'all' ? 'Todas' : tab === 'twitch' ? 'Twitch' : 'Kick'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Seguir canal da Kick */}
        <form onSubmit={onSubmitKickFollow} className="flex items-center gap-1.5 px-3.5 pb-2.5">
          <input
            type="text"
            value={kickFollowInput}
            onChange={(e) => onChangeKickFollowInput(e.target.value)}
            placeholder="Seguir canal da Kick"
            aria-label="Seguir canal da Kick"
            className="h-8 min-w-0 flex-1 rounded-md border border-white/10 bg-[#0e0e10] px-2.5 text-[13px] text-[#efeff1] placeholder:text-[#7a7a85] outline-none transition hover:border-white/20 focus:border-[#53fc18]"
          />
          <button
            type="submit"
            disabled={kickFollowLoading}
            title="Seguir canal na Kick"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#53fc18] text-black transition hover:bg-[#45e010] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        {/* Lista de canais */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-3 [scrollbar-width:thin]">
          {followedChannels.length === 0 ? (
            <p className="px-3 py-4 text-center text-[13px] leading-relaxed text-[#adadb8]">
              {platformFilter === 'twitch'
                ? 'Conecte sua Twitch abaixo para listar seus canais seguidos.'
                : 'Siga streamers da Kick acima para acompanhar lives e clipes.'}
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
                    'group relative flex h-[42px] items-center gap-2.5 rounded-md px-2 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/30',
                    isSelected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                  )}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full',
                        isKick ? 'bg-[#53fc18]' : 'bg-[#9146ff]'
                      )}
                    />
                  )}

                  <StreamerAvatar
                    src={ch.avatar}
                    name={ch.name}
                    platform={ch.platform}
                    size="sm"
                    offline={!ch.is_live}
                    ringClassName={SIDEBAR_RING}
                  />

                  <div className="min-w-0 flex-1 leading-tight">
                    <div
                      className={cn(
                        'truncate text-[13px] font-semibold',
                        ch.is_live ? 'text-[#efeff1]' : 'text-[#adadb8]'
                      )}
                    >
                      {ch.name}
                    </div>
                    <div className="truncate text-[12px] text-[#adadb8]">
                      {isKick ? 'Kick' : 'Twitch'}
                    </div>
                  </div>

                  <div
                    className={cn(
                      'shrink-0 text-right',
                      isKick && 'group-hover:opacity-0 group-focus-within:opacity-0'
                    )}
                  >
                    {ch.is_live ? (
                      <span className="inline-flex items-center gap-1.5 text-[13px] tabular-nums text-[#efeff1]">
                        <span className="h-2 w-2 rounded-full bg-[#eb0400]" />
                        {formatCompactNumber(ch.viewer_count)}
                      </span>
                    ) : (
                      <span className="text-[12px] text-[#7a7a85]">Offline</span>
                    )}
                  </div>

                  {isKick && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnfollowKick(slug);
                      }}
                      title="Deixar de seguir"
                      aria-label={`Deixar de seguir ${ch.name}`}
                      className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-md text-[#adadb8] opacity-0 transition hover:bg-[#eb0400]/15 hover:text-[#ff6b6b] group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Rodapé: contas conectadas + sair */}
      <div className="relative z-10 shrink-0 space-y-1.5 border-t border-black/60 bg-[#141416] p-2.5">
        {twitchUser ? (
          <div className="flex h-10 items-center justify-between gap-2 rounded-md bg-white/[0.04] px-2">
            <div className="flex min-w-0 items-center gap-2">
              <StreamerAvatar
                src={twitchUser.profile_image_url}
                name={twitchUser.display_name}
                platform="twitch"
                size="sm"
                ringClassName="ring-[#1c1c1f]"
              />
              <span className="truncate text-[13px] font-semibold text-white">
                {twitchUser.display_name}
              </span>
            </div>
            <button
              type="button"
              onClick={onDisconnectTwitch}
              title="Desconectar Twitch"
              aria-label="Desconectar Twitch"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#adadb8] transition hover:bg-[#eb0400]/15 hover:text-[#ff6b6b] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <a
            href="/auth/twitch"
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-[#9146ff] px-3 text-[13px] font-semibold text-white transition hover:bg-[#772ce8]"
          >
            <SiTwitch className="h-3.5 w-3.5" />
            Conectar Twitch
          </a>
        )}

        {kickSession.authenticated && kickSession.user ? (
          <div className="flex h-10 items-center justify-between gap-2 rounded-md bg-white/[0.04] px-2">
            <div className="flex min-w-0 items-center gap-2">
              <StreamerAvatar
                src={kickSession.user.profile_picture}
                name={kickSession.user.name || kickSession.user.username || 'Kick'}
                platform="kick"
                size="sm"
                ringClassName="ring-[#1c1c1f]"
              />
              <span className="truncate text-[13px] font-semibold text-white">
                {kickSession.user.name || kickSession.user.username}
              </span>
            </div>
            <button
              type="button"
              onClick={onDisconnectKick}
              title="Desconectar Kick"
              aria-label="Desconectar Kick"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#adadb8] transition hover:bg-[#eb0400]/15 hover:text-[#ff6b6b] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <a
            href="/auth/kick"
            className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-[#53fc18] px-3 text-[13px] font-bold text-black transition hover:bg-[#45e010]"
          >
            <SiKick className="h-3.5 w-3.5" />
            Conectar Kick
          </a>
        )}

        <button
          type="button"
          id="global-logout-btn"
          onClick={onGlobalLogout}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md px-3 text-[12px] font-semibold text-[#adadb8] transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair da conta
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden overflow-hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-dvh lg:w-64 lg:flex-col">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 flex h-dvh w-64 max-w-[82vw] flex-col overflow-hidden shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
