'use client';

import React from 'react';
import { Menu, RefreshCw, Search } from 'lucide-react';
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
    <header className="relative border-b border-white/[0.06] bg-[#0b0c11]/75 px-4 py-3 backdrop-blur-md lg:px-6 lg:py-0">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center gap-2.5 lg:flex-nowrap"
      >
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menu lateral"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#111319] text-zinc-300 hover:border-violet-500/40 hover:text-white lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Barra de busca ampla com seletor de plataforma acoplado */}
        <div className="flex min-w-[240px] flex-[2_1_340px] items-center overflow-hidden rounded-xl border border-white/10 bg-[#111319]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition focus-within:border-violet-500/60 focus-within:ring-2 focus-within:ring-violet-500/20">
          <select
            value={platformFilter}
            onChange={(e) => onChangePlatformFilter(e.target.value as PlatformFilter)}
            aria-label="Plataforma"
            className="h-9 shrink-0 border-r border-white/[0.07] bg-white/[0.02] px-2.5 text-xs font-medium text-zinc-300 outline-none transition hover:text-white cursor-pointer"
          >
            <option value="all" className="bg-[#111319]">Todas</option>
            <option value="twitch" className="bg-[#111319]">Twitch</option>
            <option value="kick" className="bg-[#111319]">Kick</option>
          </select>

          <div className="relative flex flex-1 items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onChangeSearchInput(e.target.value)}
              placeholder={
                platformFilter === 'kick'
                  ? 'Buscar canal na Kick (ex: xqc, adinross)...'
                  : platformFilter === 'twitch'
                    ? 'Buscar canal na Twitch (ex: gaules, casimito)...'
                    : 'Buscar streamer na Twitch ou Kick...'
              }
              className="h-9 w-full bg-transparent pr-3 pl-9 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
            />
          </div>

          <button
            type="submit"
            className="m-1 h-7 shrink-0 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 px-3.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(124,58,237,0.35)] transition hover:brightness-110 cursor-pointer"
          >
            Buscar
          </button>
        </div>

        {/* Grupo compacto de filtros + Toggle Ao Vivo */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.07] bg-[#0e1016]/90 p-1">
          <select
            value={days}
            onChange={(e) => onChangeDays(e.target.value)}
            aria-label="Período"
            className="h-7 rounded-lg border border-transparent bg-white/[0.03] px-2 text-xs font-medium text-zinc-300 outline-none transition hover:border-white/10 hover:text-white focus:border-violet-500/50 cursor-pointer"
          >
            <option value="1" className="bg-[#111319]">24h</option>
            <option value="7" className="bg-[#111319]">7 dias</option>
            <option value="30" className="bg-[#111319]">30 dias</option>
          </select>

          <span className="h-4 w-px bg-white/[0.07]" aria-hidden="true" />

          <select
            value={sortBy}
            onChange={(e) => onChangeSortBy(e.target.value as SortMode)}
            aria-label="Ordenação"
            className="h-7 rounded-lg border border-transparent bg-white/[0.03] px-2 text-xs font-medium text-zinc-300 outline-none transition hover:border-white/10 hover:text-white focus:border-violet-500/50 cursor-pointer"
          >
            <option value="velocity" className="bg-[#111319]">Mais Virais</option>
            <option value="date" className="bg-[#111319]">Mais Recentes</option>
            <option value="views" className="bg-[#111319]">Mais Vistos</option>
          </select>

          <span className="h-4 w-px bg-white/[0.07]" aria-hidden="true" />

          <label
            title="Atualiza o radar silenciosamente a cada 60 segundos"
            className={cn(
              'inline-flex h-7 shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition',
              autoRefresh
                ? 'border-violet-500/35 bg-violet-500/12 text-zinc-100'
                : 'border-transparent bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
            )}
          >
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => onChangeAutoRefresh(e.target.checked)}
              className="sr-only"
            />
            <span
              className={cn(
                'relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition-colors',
                autoRefresh ? 'bg-violet-600' : 'bg-zinc-700'
              )}
            >
              <span
                className={cn(
                  'inline-block h-2.5 w-2.5 transform rounded-full bg-white transition-transform',
                  autoRefresh ? 'translate-x-3' : 'translate-x-0.5'
                )}
              />
            </span>
            <RefreshCw className={cn('h-2.5 w-2.5', autoRefresh && 'text-violet-300')} />
            <span className="hidden xl:inline">Ao Vivo</span>
            {lastUpdated && (
              <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                {lastUpdated}
              </span>
            )}
          </label>
        </div>
      </form>
    </header>
  );
}
