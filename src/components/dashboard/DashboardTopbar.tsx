'use client';

import React, { useEffect, useRef } from 'react';
import {
  ArrowDownAZ,
  Calendar,
  Clock,
  Eye,
  Flame,
  LogOut,
  Menu,
  Pause,
  RefreshCw,
  Search,
  X,
  Zap
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DarkSelect } from '@/components/ui/DarkSelect';
import type { PlatformFilter, SortMode } from '@/types/radar';

interface DashboardTopbarProps {
  onOpenMobileMenu: () => void;
  platformFilter: PlatformFilter;
  onChangePlatformFilter: (val: PlatformFilter) => void;
  searchInput: string;
  onChangeSearchInput: (val: string) => void;
  onClearSearch?: () => void;
  days: string;
  onChangeDays: (val: string) => void;
  sortBy: SortMode;
  onChangeSortBy: (val: SortMode) => void;
  autoRefresh: boolean;
  onChangeAutoRefresh: (checked: boolean) => void;
  autoRefreshCountdownSec?: number;
  isSyncing?: boolean;
  onManualSync?: () => void;
  lastUpdated: string;
  onSubmitSearch: (e: React.FormEvent) => void;
  onGlobalLogout?: () => void;
}

const PLATFORM_TABS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'twitch', label: 'Twitch' },
  { id: 'kick', label: 'Kick' },
  { id: 'multistream', label: 'Multistream' }
];

export function DashboardTopbar({
  onOpenMobileMenu,
  platformFilter,
  onChangePlatformFilter,
  searchInput,
  onChangeSearchInput,
  onClearSearch,
  days,
  onChangeDays,
  sortBy,
  onChangeSortBy,
  autoRefresh,
  onChangeAutoRefresh,
  autoRefreshCountdownSec = 30,
  isSyncing = false,
  onManualSync,
  lastUpdated,
  onSubmitSearch,
  onGlobalLogout
}: DashboardTopbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          Boolean(target?.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((30 - autoRefreshCountdownSec) / 30) * 100))
  );

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#070B0A]/80 px-4 py-2.5 backdrop-blur-xl lg:px-6">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 xl:flex-nowrap"
      >
        {/* Mobile: menu + logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B1110]/85 text-[#F4F7F6] transition hover:border-emerald-400/20 hover:bg-[#0E1614] cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/25 to-emerald-500/20 text-emerald-300">
            <Zap className="h-3.5 w-3.5" />
          </span>
        </div>

        {/* Busca com atalho ⌘K / / e Esc para limpar/fechar */}
        <div className="relative flex min-w-[220px] max-w-sm flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#647470]" />
          <input
            ref={inputRef}
            type="text"
            value={searchInput}
            onChange={(e) => onChangeSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                if (searchInput.trim()) {
                  onChangeSearchInput('');
                  onClearSearch?.();
                } else {
                  inputRef.current?.blur();
                }
              }
            }}
            placeholder={
              platformFilter === 'kick'
                ? 'Buscar streamer ou jogo na Kick...'
                : platformFilter === 'twitch'
                  ? 'Buscar streamer ou jogo na Twitch...'
                  : 'Buscar streamer...'
            }
            className="h-8 w-full rounded-xl border border-white/[0.06] bg-[#0B1110]/85 pr-18 pl-8 font-sans text-xs text-[#F4F7F6] placeholder:text-[#647470] outline-none transition hover:border-emerald-400/20 focus:border-violet-400/40 focus:bg-[#0E1614]"
          />
          {searchInput.trim() ? (
            <div className="absolute right-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onChangeSearchInput('');
                  onClearSearch?.();
                  inputRef.current?.focus();
                }}
                title="Limpar busca (Esc)"
                aria-label="Limpar busca"
                className="flex h-5 w-5 items-center justify-center rounded text-[#94A39F] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#7C3AED] px-2 py-0.5 font-sans text-[11px] font-medium text-white shadow-sm transition hover:bg-[#6D28D9] cursor-pointer"
              >
                Ir
              </button>
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-2 hidden items-center gap-1 sm:flex"
            >
              <kbd className="rounded-md border border-white/[0.08] bg-[#0F1715] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#94A39F]">
                ⌘K
              </kbd>
            </div>
          )}
        </div>

        {/* Filtros padronizados: Segmented Control | Período | Ordenação | Auto 30s | Sync */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented control translúcido: pill neutro elevado em Todas, sutil violeta/esmeralda nos específicos */}
          <div className="inline-flex h-8 items-center rounded-xl border border-white/[0.06] bg-[#0B1110]/85 p-0.5">
            {PLATFORM_TABS.map((tab) => {
              const active = platformFilter === tab.id;
              const activeStyle =
                tab.id === 'kick'
                  ? 'border border-emerald-500/25 bg-emerald-500/15 text-emerald-300 shadow-sm'
                  : tab.id === 'twitch' || tab.id === 'multistream'
                    ? 'border border-purple-500/25 bg-purple-500/15 text-purple-300 shadow-sm'
                    : 'border border-white/15 bg-white/10 text-white shadow-sm';

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangePlatformFilter(tab.id)}
                  className={cn(
                    'h-7 rounded-lg px-2.5 font-sans text-xs font-medium transition cursor-pointer',
                    active ? activeStyle : 'border border-transparent text-[#94A39F] hover:text-[#F4F7F6]'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <DarkSelect
            value={days}
            onChange={(next) => onChangeDays(next)}
            ariaLabel="Período"
            leadingIcon={<Calendar className="h-3.5 w-3.5" />}
            align="right"
            options={[
              { value: '1', label: 'Últimas 24h', shortLabel: '24h' },
              { value: '7', label: 'Últimos 7 dias', shortLabel: '7 dias' },
              { value: '30', label: 'Últimos 30 dias', shortLabel: '30 dias' }
            ]}
          />

          <DarkSelect
            value={sortBy}
            onChange={(next) => onChangeSortBy(next)}
            ariaLabel="Ordenação"
            align="right"
            options={[
              {
                value: 'velocity',
                label: 'Mais virais',
                icon: <Flame className="h-3.5 w-3.5" />
              },
              {
                value: 'views',
                label: 'Mais vistos',
                icon: <Eye className="h-3.5 w-3.5" />
              },
              {
                value: 'date',
                label: 'Mais recentes',
                icon: <Clock className="h-3.5 w-3.5" />
              },
              {
                value: 'az',
                label: 'Ordem A–Z',
                shortLabel: 'A–Z',
                icon: <ArrowDownAZ className="h-3.5 w-3.5" />
              }
            ]}
          />

          {/* Pill AUTO 30s com pause/play real */}
          <button
            type="button"
            onClick={() => onChangeAutoRefresh(!autoRefresh)}
            title={
              autoRefresh
                ? `Auto-refresh de 30s ativo (próxima atualização em ${autoRefreshCountdownSec}s) — clique para pausar`
                : 'Auto-refresh de 30s pausado — clique para retomar'
            }
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 font-sans text-[11px] font-medium transition cursor-pointer',
              autoRefresh
                ? 'border-violet-400/25 bg-[#0B1110]/85 text-[#F4F7F6] hover:border-violet-400/40 hover:bg-[#0E1614]'
                : 'border-white/[0.05] bg-[#0B1110]/60 text-[#647470] hover:border-white/[0.12] hover:text-[#94A39F]'
            )}
          >
            {autoRefresh ? (
              <>
                <span className="font-sans text-[10px] font-semibold tracking-wider text-[#A78BFA]">
                  AUTO
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#F4F7F6]">
                  {autoRefreshCountdownSec}s
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-1 w-6 overflow-hidden rounded-full bg-white/10 sm:inline-flex"
                >
                  <span
                    style={{ width: `${progressPct}%` }}
                    className="h-full bg-[#8B5CF6] transition-all duration-500"
                  />
                </span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-[#647470]" />
                <span>AUTO OFF</span>
              </>
            )}
          </button>

          {/* Botão Sync em verde esmeralda sutil com indicador discreto sem empurrar a página */}
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => onManualSync?.()}
            title={
              lastUpdated
                ? `Sincronizar agora (última sincronização às ${lastUpdated})`
                : 'Sincronizar agora'
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 font-sans text-xs font-medium text-emerald-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white disabled:opacity-75 cursor-pointer"
          >
            {isSyncing ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin text-emerald-300" />
                <span className="text-[11px] text-emerald-200">Sync...</span>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
                <span>Sync</span>
                {lastUpdated && (
                  <span className="font-mono text-[11px] tabular-nums text-emerald-300/90">
                    {lastUpdated}
                  </span>
                )}
              </>
            )}
          </button>

          {onGlobalLogout && (
            <button
              type="button"
              onClick={onGlobalLogout}
              title="Sair da conta e voltar para a tela de login do Viral Radar"
              aria-label="Voltar para a tela de login"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B1110]/85 px-2.5 font-sans text-xs font-medium text-[#94A39F] transition hover:border-violet-400/35 hover:bg-[#0E1614] hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-emerald-300/90" />
              <span className="hidden sm:inline">Tela de login</span>
            </button>
          )}
        </div>
      </form>
    </header>
  );
}
