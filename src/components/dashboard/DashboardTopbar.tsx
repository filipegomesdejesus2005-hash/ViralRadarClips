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
    <header className="relative border-b border-white/[0.08] bg-[#0c0c10]/80 px-4 py-3 lg:px-6 lg:py-0">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center gap-2.5 lg:flex-nowrap"
      >
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menu lateral"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121216] text-zinc-300 hover:border-purple-500/40 hover:text-white lg:hidden cursor-pointer"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Seletor compacto de plataforma */}
        <select
          value={platformFilter}
          onChange={(e) => onChangePlatformFilter(e.target.value as PlatformFilter)}
          aria-label="Plataforma"
          className="h-9 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5 text-xs font-medium text-zinc-200 outline-none transition hover:border-white/20 focus:border-[#9146ff]"
        >
          <option value="all">Todas</option>
          <option value="twitch">Twitch</option>
          <option value="kick">Kick</option>
        </select>

        {/* Campo de busca de streamer */}
        <div className="relative flex min-w-[200px] flex-1 items-center">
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
                  : 'Buscar streamer da Twitch ou Kick...'
            }
            className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#121216] pr-3 pl-9 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition hover:border-white/20 focus:border-[#9146ff] focus:ring-2 focus:ring-[#9146ff]/25"
          />
        </div>

        {/* Período */}
        <select
          value={days}
          onChange={(e) => onChangeDays(e.target.value)}
          aria-label="Período"
          className="h-9 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5 text-xs font-medium text-zinc-200 outline-none transition hover:border-white/20 focus:border-[#9146ff]"
        >
          <option value="1">24h</option>
          <option value="7">7 dias</option>
          <option value="30">30 dias</option>
        </select>

        {/* Ordenação */}
        <select
          value={sortBy}
          onChange={(e) => onChangeSortBy(e.target.value as SortMode)}
          aria-label="Ordenação"
          className="h-9 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5 text-xs font-medium text-zinc-200 outline-none transition hover:border-white/20 focus:border-[#9146ff]"
        >
          <option value="velocity">Mais Virais (views/h)</option>
          <option value="date">Mais Recentes</option>
          <option value="views">Mais Vistos</option>
        </select>

        {/* Switch Ao Vivo (60s) */}
        <label
          title="Atualiza o radar silenciosamente a cada 60 segundos"
          className={cn(
            'inline-flex h-9 shrink-0 cursor-pointer select-none items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition',
            autoRefresh
              ? 'border-[#9146ff]/45 bg-[#9146ff]/10 text-zinc-100'
              : 'border-white/[0.08] bg-[#121216] text-zinc-400 hover:border-white/20'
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
              'relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
              autoRefresh ? 'bg-[#9146ff]' : 'bg-zinc-700'
            )}
          >
            <span
              className={cn(
                'inline-block h-3 w-3 transform rounded-full bg-white transition-transform',
                autoRefresh ? 'translate-x-3.5' : 'translate-x-0.5'
              )}
            />
          </span>
          <RefreshCw className={cn('h-3 w-3', autoRefresh && 'text-[#bf94ff]')} />
          <span className="hidden sm:inline">Ao Vivo (60s)</span>
          {lastUpdated && (
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              {lastUpdated}
            </span>
          )}
        </label>

        {/* Botão Buscar */}
        <button
          type="submit"
          className="h-9 shrink-0 rounded-lg bg-gradient-to-r from-[#9146ff] to-[#6d28d9] px-4 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(145,70,255,0.35)] hover:brightness-110 transition cursor-pointer"
        >
          Buscar
        </button>
      </form>
    </header>
  );
}
