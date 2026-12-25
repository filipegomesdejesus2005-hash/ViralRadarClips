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

const PILL_SELECT =
  'h-[30px] rounded-md bg-[#2f2f35] px-2.5 text-[13px] font-semibold text-[#efeff1] outline-none transition hover:bg-[#3a3a3d] focus-visible:ring-2 focus-visible:ring-[#9146ff] cursor-pointer';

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
    <header className="relative z-20 bg-[#18181b] px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.9)] lg:px-5">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex min-h-[38px] max-w-[1440px] flex-wrap items-center gap-2 lg:flex-nowrap"
      >
        {/* Mobile: menu + logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#efeff1] hover:bg-white/10 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#9146ff] to-[#53fc18] text-black">
            <Zap className="h-3.5 w-3.5 fill-current" />
          </span>
        </div>

        {/* Busca no estilo Twitch: input + botão quadrado acoplado */}
        <div className="flex min-w-[240px] flex-[2_1_360px] items-stretch">
          <select
            value={platformFilter}
            onChange={(e) => onChangePlatformFilter(e.target.value as PlatformFilter)}
            aria-label="Plataforma"
            className="h-9 shrink-0 rounded-l-md border border-r-0 border-white/15 bg-[#2f2f35] px-2.5 text-[13px] font-semibold text-[#efeff1] outline-none transition hover:bg-[#3a3a3d] cursor-pointer"
          >
            <option value="all">Todas</option>
            <option value="twitch">Twitch</option>
            <option value="kick">Kick</option>
          </select>

          <input
            type="text"
            value={searchInput}
            onChange={(e) => onChangeSearchInput(e.target.value)}
            placeholder={
              platformFilter === 'kick'
                ? 'Buscar canal na Kick (ex: xqc, adinross)'
                : platformFilter === 'twitch'
                  ? 'Buscar canal na Twitch (ex: gaules, casimito)'
                  : 'Buscar streamer na Twitch ou Kick'
            }
            className="h-9 min-w-0 flex-1 border border-white/15 bg-[#0e0e10] px-3 text-[14px] text-[#efeff1] placeholder:text-[#7a7a85] outline-none transition hover:border-white/25 focus:border-[#9146ff] focus:shadow-[inset_0_0_0_1px_#9146ff]"
          />

          <button
            type="submit"
            aria-label="Buscar"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-r-md bg-[#9146ff] px-3.5 text-[13px] font-semibold text-white transition hover:bg-[#772ce8] cursor-pointer"
          >
            <Search className="h-4 w-4" />
            <span className="hidden sm:inline">Buscar</span>
          </button>
        </div>

        {/* Filtros compactos em "pills" cinzas (Twitch) + toggle verde (Kick) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={days}
            onChange={(e) => onChangeDays(e.target.value)}
            aria-label="Período"
            className={PILL_SELECT}
          >
            <option value="1">24h</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => onChangeSortBy(e.target.value as SortMode)}
            aria-label="Ordenação"
            className={PILL_SELECT}
          >
            <option value="velocity">Mais Virais</option>
            <option value="date">Mais Recentes</option>
            <option value="views">Mais Vistos</option>
          </select>

          <label
            title="Atualiza o radar silenciosamente a cada 60 segundos"
            className="inline-flex h-[30px] shrink-0 cursor-pointer select-none items-center gap-2 rounded-md bg-[#2f2f35] px-2.5 text-[13px] font-semibold text-[#efeff1] transition hover:bg-[#3a3a3d]"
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
                autoRefresh ? 'bg-[#53fc18]' : 'bg-[#53535f]'
              )}
            >
              <span
                className={cn(
                  'inline-block h-3 w-3 rounded-full transition-transform',
                  autoRefresh ? 'translate-x-3.5 bg-black' : 'translate-x-0.5 bg-white'
                )}
              />
            </span>
            <span className="inline-flex items-center gap-1.5">
              {autoRefresh && <span className="h-1.5 w-1.5 rounded-full bg-[#eb0400] animate-pulse" />}
              Ao Vivo
            </span>
            {lastUpdated && (
              <span className="font-mono text-[11px] tabular-nums text-[#adadb8]">
                {lastUpdated}
              </span>
            )}
          </label>
        </div>
      </form>
    </header>
  );
}
