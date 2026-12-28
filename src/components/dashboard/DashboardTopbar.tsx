'use client';

import React from 'react';
import { Menu, Search, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PlatformFilter, SortMode } from '@/types/radar';

interface DashboardTopbarProps {
  onOpenMobileMenu: () => void;
  platformFilter: PlatformFilter;
  onChangePlatformFilter: (val: PlatformFilter) => void;
  searchInput: string;
  onChangeSearchInput: (val: string) => void;
  days: string;
  onChangeDays: (val: string) => void;
  sortBy: SortMode;
  onChangeSortBy: (val: SortMode) => void;
  autoRefresh: boolean;
  onChangeAutoRefresh: (checked: boolean) => void;
  lastUpdated: string;
  onSubmitSearch: (e: React.FormEvent) => void;
}

const MINIMAL_SELECT =
  'h-8 rounded-lg border border-white/[0.07] bg-[#141418] px-2.5 text-xs font-medium text-zinc-300 outline-none transition hover:border-white/15 hover:text-white focus-visible:border-white/25 cursor-pointer';

export function DashboardTopbar({
  onOpenMobileMenu,
  platformFilter,
  onChangePlatformFilter,
  searchInput,
  onChangeSearchInput,
  days,
  onChangeDays,
  sortBy,
  onChangeSortBy,
  autoRefresh,
  onChangeAutoRefresh,
  lastUpdated,
  onSubmitSearch
}: DashboardTopbarProps) {
  return (
    <header className="relative z-20 border-b border-white/[0.06] bg-[#0b0b0e]/90 px-4 py-2.5 backdrop-blur-md lg:px-6">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-2.5 lg:flex-nowrap"
      >
        {/* Mobile: menu + logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-white">
            <Zap className="h-3.5 w-3.5" />
          </span>
        </div>

        {/* Busca minimalista unificada */}
        <div className="relative flex min-w-[220px] max-w-md flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => onChangeSearchInput(e.target.value)}
            placeholder={
              platformFilter === 'kick'
                ? 'Buscar canal na Kick...'
                : platformFilter === 'twitch'
                  ? 'Buscar canal na Twitch...'
                  : 'Buscar streamer...'
            }
            className="h-8 w-full rounded-lg border border-white/[0.07] bg-[#141418] pr-16 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition hover:border-white/15 focus:border-white/25"
          />
          {searchInput.trim() && (
            <button
              type="submit"
              className="absolute right-1.5 rounded-md bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/15 hover:text-white cursor-pointer"
            >
              Ir
            </button>
          )}
        </div>

        {/* Controles discretos alinhados à direita */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Filtro de plataforma enxuto */}
          <div className="inline-flex h-8 items-center rounded-lg border border-white/[0.07] bg-[#141418] p-0.5">
            {(['all', 'twitch', 'kick'] as const).map((tab) => {
              const active = platformFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangePlatformFilter(tab)}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-xs font-medium transition cursor-pointer',
                    active
                      ? 'bg-white/[0.10] text-white'
                      : 'text-zinc-500 hover:text-zinc-300'
                  )}
                >
                  {tab === 'all' ? 'Todas' : tab === 'twitch' ? 'Twitch' : 'Kick'}
                </button>
              );
            })}
          </div>

          <select
            value={days}
            onChange={(e) => onChangeDays(e.target.value)}
            aria-label="Período"
            className={MINIMAL_SELECT}
          >
            <option value="1">24h</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => onChangeSortBy(e.target.value as SortMode)}
            aria-label="Ordenação"
            className={MINIMAL_SELECT}
          >
            <option value="velocity">Mais virais</option>
            <option value="date">Recentes</option>
            <option value="views">Mais vistos</option>
          </select>

          <button
            type="button"
            onClick={() => onChangeAutoRefresh(!autoRefresh)}
            title={
              autoRefresh
                ? `Atualização automática ativa${lastUpdated ? ` (${lastUpdated})` : ''}`
                : 'Atualização automática pausada'
            }
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer',
              autoRefresh
                ? 'border-white/[0.08] bg-[#141418] text-zinc-200 hover:border-white/15'
                : 'border-white/[0.05] bg-transparent text-zinc-500 hover:text-zinc-300'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                autoRefresh ? 'bg-emerald-400' : 'bg-zinc-600'
              )}
            />
            <span>Sync</span>
            {lastUpdated && (
              <span className="hidden font-mono text-[11px] tabular-nums text-zinc-500 sm:inline">
                {lastUpdated}
              </span>
            )}
          </button>
        </div>
      </form>
    </header>
  );
}
