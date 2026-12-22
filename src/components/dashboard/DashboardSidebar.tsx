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
  X,
  Zap
} from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type {
  FollowedChannel,
  KickSessionState,
  Platform,
  PlatformFilter
} from '@/types/radar';

export type DashboardSectionTab = 'feed' | 'live' | 'clips' | 'integrations';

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
    {
      id: 'feed',
      label: 'Feed Geral',
      icon: <LayoutGrid className="h-4 w-4" />
    },
    {
      id: 'live',
      label: 'Transmissões ao Vivo',
      icon: <Radio className="h-4 w-4" />
    },
    {
      id: 'clips',
      label: 'Clipes Virais',
      icon: <Flame className="h-4 w-4" />
    },
    {
      id: 'integrations',
      label: 'Integrações',
      icon: <Link2 className="h-4 w-4" />
    }
  ];

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#0c0d12] border-r border-white/[0.06] text-zinc-100">
      {/* Topo: Logo */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <Link
          href="/dashboard"
          onClick={() => {
            onSelectTab('feed');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 group"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#9146ff] to-[#6d28d9] text-white shadow-[0_0_20px_rgba(145,70,255,0.4)]">
            <Zap className="h-4 w-4 fill-current" />
          </span>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight text-white">
              ⚡ Viral Radar
            </div>
            <div className="text-[11px] font-medium text-zinc-500">
              Twitch &amp; Kick
            </div>
          </div>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Menu de Navegação */}
      <div className="shrink-0 px-3 pt-3 pb-2.5">
        <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Navegação
        </p>
        <nav className="flex flex-col gap-0.5">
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
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer',
                  active
                    ? 'bg-[#9146ff]/15 text-white border border-[#9146ff]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-zinc-400 border border-transparent hover:bg-white/[0.04] hover:text-zinc-100'
                )}
              >
                <span className={active ? 'text-[#bf94ff]' : 'text-zinc-500'}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Canais Seguidos / Acompanhados */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-white/[0.06] px-3 pt-3">
        <div className="mb-2 flex items-center justify-between gap-1.5 px-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Canais ({followedChannels.length})
            </span>
            {onOpenKickSync && (
              <button
                type="button"
                onClick={() => {
                  onOpenKickSync();
                  onCloseMobile();
                }}
                title={
                  kickWebAutoSync
                    ? 'Auto-Sync Kick ativo (clique para gerenciar)'
                    : 'Sincronizar canais seguidos na Kick'
                }
                aria-label="Sincronizar canais seguidos na Kick"
                className={cn(
                  'inline-flex h-5 w-5 items-center justify-center rounded-md border transition cursor-pointer',
                  kickWebAutoSync
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:bg-white/[0.07] hover:text-zinc-200'
                )}
              >
                <RefreshCw className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
          <div className="inline-flex rounded-md border border-white/[0.07] bg-[#08090d] p-0.5 text-[10px] font-semibold">
            {(['all', 'twitch', 'kick'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onChangePlatformFilter(tab)}
                className={cn(
                  'rounded px-1.5 py-0.5 transition cursor-pointer',
                  platformFilter === tab
                    ? tab === 'kick'
                      ? 'bg-[#00e676]/15 text-[#53fc18]'
                      : tab === 'twitch'
                        ? 'bg-[#9146ff]/25 text-[#d8b4fe]'
                        : 'bg-zinc-800 text-white'
                    : 'text-zinc-500 hover:text-zinc-300'
                )}
              >
                {tab === 'all' ? 'Todas' : tab === 'twitch' ? 'Twitch' : 'Kick'}
              </button>
            ))}
          </div>
        </div>

        {/* Adicionar canal da Kick + Ação discreta de sincronização */}
        <form onSubmit={onSubmitKickFollow} className="mb-1.5 flex items-center gap-1.5">
          <input
            type="text"
            value={kickFollowInput}
            onChange={(e) => onChangeKickFollowInput(e.target.value)}
            placeholder="+ Seguir canal da Kick"
            aria-label="Seguir canal da Kick"
            className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.07] bg-[#08090d] px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-emerald-500/50"
          />
          <button
            type="submit"
            disabled={kickFollowLoading}
            title="Seguir canal na Kick"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-emerald-500/40 hover:bg-emerald-500/15 hover:text-emerald-300 transition disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>

        {onOpenKickSync && (
          <button
            type="button"
            onClick={() => {
              onOpenKickSync();
              onCloseMobile();
            }}
            className="mb-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200 transition cursor-pointer"
          >
            <RefreshCw
              className={cn(
                'h-3 w-3 shrink-0',
                kickWebAutoSync ? 'text-emerald-400' : 'text-zinc-500'
              )}
            />
            <span className="truncate">
              {kickWebAutoSync ? 'Auto-Sync Kick ativo' : 'Sincronizar seguidos da Kick'}
            </span>
          </button>
        )}

        {/* Lista Rolável de Canais (isolada com min-h-0 para nunca sobrepor o rodapé) */}
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1 pb-3 [scrollbar-width:thin]">
          {followedChannels.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-zinc-500 leading-relaxed">
              {platformFilter === 'twitch'
                ? 'Conecte sua Twitch abaixo para listar seus canais seguidos.'
                : 'Adicione streamers da Kick acima para acompanhar lives e clipes.'}
            </p>
          ) : (
            followedChannels.map((ch) => {
              const slug = ch.slug || ch.login || '';
              const key = `${ch.platform}:${slug}`;
              const isSelected = activeFollowedKey === key;

              return (
                <div
                  key={key}
                  onClick={() => {
                    onSelectChannel(slug, ch.platform);
                    onCloseMobile();
                  }}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs transition cursor-pointer border',
                    isSelected
                      ? ch.platform === 'kick'
                        ? 'border-[#00e676]/40 bg-[#00e676]/10 text-white'
                        : 'border-[#9146ff]/45 bg-[#9146ff]/15 text-white'
                      : 'border-transparent text-zinc-300 hover:bg-white/[0.04] hover:text-white'
                  )}
                >
                  <div className="relative shrink-0">
                    {ch.avatar ? (
                      <img
                        src={ch.avatar}
                        alt={ch.name}
                        className={cn(
                          'h-8 w-8 rounded-full object-cover border',
                          ch.platform === 'kick'
                            ? 'border-[#00e676]/60'
                            : 'border-[#9146ff]/60'
                        )}
                      />
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-300">
                        {ch.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    {ch.is_live && (
                      <span
                        title="Ao vivo agora"
                        className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#0e0e12] animate-pulse"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{ch.name}</span>
                      <span
                        className={cn(
                          'shrink-0 rounded px-1 py-0.2 font-mono text-[9px] font-bold',
                          ch.platform === 'kick'
                            ? 'bg-[#00e676]/15 text-[#53fc18]'
                            : 'bg-[#9146ff]/20 text-[#bf94ff]'
                        )}
                      >
                        {ch.platform === 'kick' ? 'K' : 'T'}
                      </span>
                    </div>
                    {ch.is_live ? (
                      <div className="font-mono text-[10px] tabular-nums text-rose-400">
                        ● {Number(ch.viewer_count || 0).toLocaleString('pt-BR')}
                      </div>
                    ) : (
                      <div className="text-[10px] text-zinc-600">Offline</div>
                    )}
                  </div>

                  {ch.platform === 'kick' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnfollowKick(slug);
                      }}
                      title="Deixar de seguir"
                      className="opacity-0 group-hover:opacity-100 rounded p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400 transition cursor-pointer"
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

      {/* Rodapé Minimalista da Sidebar: Contas Conectadas + Sair */}
      <div className="relative z-10 shrink-0 border-t border-white/[0.08] bg-[#0a0a0e] p-2.5 space-y-1.5">

        {/* Conta Twitch Minimalista */}
        {twitchUser ? (
          <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={twitchUser.profile_image_url}
                alt={twitchUser.display_name}
                className="h-6 w-6 shrink-0 rounded-full border border-[#9146ff] object-cover"
              />
              <span className="truncate text-xs font-semibold text-white">
                {twitchUser.display_name}
              </span>
              <SiTwitch className="h-3 w-3 shrink-0 text-[#9146ff]" title="Twitch conectada" />
            </div>
            <button
              type="button"
              onClick={onDisconnectTwitch}
              title="Desconectar Twitch"
              aria-label="Desconectar Twitch"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <a
            href="/auth/twitch"
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 px-3 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition"
          >
            <SiTwitch className="h-3.5 w-3.5 text-[#9146ff]" />
            Conectar Twitch
          </a>
        )}

        {/* Conta Kick Minimalista */}
        {kickSession.authenticated && kickSession.user ? (
          <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5">
            <div className="flex min-w-0 items-center gap-2">
              {kickSession.user.profile_picture ? (
                <img
                  src={kickSession.user.profile_picture}
                  alt={kickSession.user.name}
                  className="h-6 w-6 shrink-0 rounded-full border border-[#00e676] object-cover"
                />
              ) : (
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#00e676]/20 text-[10px] font-bold text-[#53fc18]">
                  K
                </div>
              )}
              <span className="truncate text-xs font-semibold text-white">
                {kickSession.user.name || kickSession.user.username}
              </span>
              <SiKick className="h-3 w-3 shrink-0 text-[#53fc18]" title="Kick conectada" />
            </div>
            <button
              type="button"
              onClick={onDisconnectKick}
              title="Desconectar Kick"
              aria-label="Desconectar Kick"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <a
            href="/auth/kick"
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#00e676]/30 bg-[#00e676]/10 px-3 text-xs font-semibold text-[#53fc18] hover:bg-[#00e676]/20 transition"
          >
            <SiKick className="h-3.5 w-3.5" />
            Conectar Kick
          </a>
        )}

        {/* Sair Global */}
        <button
          type="button"
          id="global-logout-btn"
          onClick={onGlobalLogout}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-transparent px-3 text-[11px] font-medium text-zinc-400 hover:border-rose-500/35 hover:bg-rose-500/10 hover:text-rose-300 transition cursor-pointer"
        >
          <LogOut className="h-3 w-3" />
          Sair da conta
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:h-dvh lg:w-64 lg:flex-col overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-dvh w-64 max-w-[82vw] flex-col overflow-hidden shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
