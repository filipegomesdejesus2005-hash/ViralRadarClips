'use client';

import React, { useEffect, useRef } from 'react';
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

const CONTROL_SELECT =
  'h-8 rounded-lg border border-white/[0.06] bg-[#111114] px-2.5 text-xs font-medium text-zinc-300 outline-none transition hover:border-white/[0.12] hover:bg-[#18181B] hover:text-white focus-visible:border-white/20 cursor-pointer';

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

  return (
    <header className="relative z-20 border-b border-white/[0.06] bg-[#09090B]/85 px-4 py-2.5 backdrop-blur-md lg:px-6">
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
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-[#111114] text-zinc-300 transition hover:border-white/[0.12] hover:bg-[#18181B] hover:text-white cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-purple-500/25 bg-purple-500/15 text-purple-300">
            <Zap className="h-3.5 w-3.5" />
          </span>
        </div>

        {/* Busca com atalho ⌘K / / */}
        <div className="relative flex min-w-[230px] max-w-md flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
          <input
            ref={inputRef}
            type="text"
            value={searchInput}
            onChange={(e) => onChangeSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                inputRef.current?.blur();
              }
            }}
            placeholder={
              platformFilter === 'kick'
                ? 'Buscar canal na Kick...'
                : platformFilter === 'twitch'
                  ? 'Buscar canal na Twitch...'
                  : 'Buscar streamer...'
            }
            className="h-8 w-full rounded-lg border border-white/[0.06] bg-[#111114] pr-16 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition hover:border-white/[0.12] focus:border-white/20 focus:bg-[#141418]"
          />
          {searchInput.trim() ? (
            <button
              type="submit"
              className="absolute right-1.5 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm transition hover:bg-white/15 cursor-pointer"
            >
              Buscar
            </button>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-2 hidden items-center gap-1 sm:flex"
            >
              <kbd className="rounded border border-white/[0.08] bg-[#18181B] px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400">
                ⌘K
              </kbd>
            </div>
          )}
        </div>

        {/* Filtros padronizados em altura (h-8), espaçamento e bordas suaves */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de plataforma com pill elevado no estado ativo */}
          <div className="inline-flex h-8 items-center rounded-lg border border-white/[0.06] bg-[#111114] p-0.5">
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
                      ? 'bg-white/10 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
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
            className={CONTROL_SELECT}
          >
            <option value="1">24h</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => onChangeSortBy(e.target.value as SortMode)}
            aria-label="Ordenação"
            className={CONTROL_SELECT}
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
                ? `Sincronização automática ativa a cada 60s${lastUpdated ? ` (última às ${lastUpdated})` : ''}`
                : 'Sincronização automática pausada — clique para ativar'
            }
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer',
              autoRefresh
                ? 'border-white/[0.06] bg-[#111114] text-zinc-200 hover:border-white/[0.12] hover:bg-[#18181B]'
                : 'border-white/[0.05] bg-[#111114]/60 text-zinc-500 hover:border-white/[0.10] hover:text-zinc-300'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                autoRefresh
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                  : 'bg-zinc-600'
              )}
            />
            <span>Sync</span>
            {lastUpdated && (
              <span className="hidden font-mono text-[11px] tabular-nums text-zinc-400 sm:inline">
                {lastUpdated}
              </span>
            )}
          </button>
        </div>
      </form>
    </header>
  );
}
