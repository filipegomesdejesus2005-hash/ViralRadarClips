'use client';

import React, { useEffect, useRef } from 'react';
import { Menu, Pause, RefreshCw, Search, X, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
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
}

const CONTROL_SELECT =
  'h-8 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2.5 text-xs font-medium text-zinc-300 outline-none transition hover:border-emerald-400/20 hover:bg-[#141B19] hover:text-white focus-visible:border-purple-400/40 cursor-pointer';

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

  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((30 - autoRefreshCountdownSec) / 30) * 100))
  );

  return (
    <header className="relative z-20 border-b border-white/[0.06] bg-[#070B0A]/88 px-4 py-2.5 backdrop-blur-md lg:px-6">
      <form
        onSubmit={onSubmitSearch}
        className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2.5 xl:flex-nowrap"
      >
        {/* Mobile: menu + logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Abrir menu lateral"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-[#0E1312] text-zinc-300 transition hover:border-emerald-400/20 hover:bg-[#141B19] hover:text-white cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-purple-400/30 bg-purple-500/15 text-emerald-300">
            <Zap className="h-3.5 w-3.5" />
          </span>
        </div>

        {/* Busca com atalho ⌘K / / e Esc para limpar/fechar */}
        <div className="relative flex min-w-[220px] max-w-sm flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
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
            className="h-8 w-full rounded-lg border border-white/[0.06] bg-[#0E1312] pr-18 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition hover:border-emerald-400/20 focus:border-purple-400/45 focus:bg-[#121817]"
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
                className="flex h-5 w-5 items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#7C3AED] px-2 py-0.5 text-[11px] font-medium text-white shadow-sm transition hover:bg-[#6D28D9] cursor-pointer"
              >
                Ir
              </button>
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-2 hidden items-center gap-1 sm:flex"
            >
              <kbd className="rounded border border-white/[0.08] bg-[#141B19] px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-400">
                ⌘K
              </kbd>
            </div>
          )}
        </div>

        {/* Filtros padronizados: Plataforma (+ Multistream) | Período | Ordenação | Auto 30s | Sync */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Plataforma com Electric Violet no item ativo */}
          <div className="inline-flex h-8 items-center rounded-lg border border-white/[0.06] bg-[#0E1312] p-0.5">
            {PLATFORM_TABS.map((tab) => {
              const active = platformFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangePlatformFilter(tab.id)}
                  className={cn(
                    'h-7 rounded-md px-2.5 text-xs font-medium transition cursor-pointer',
                    active
                      ? 'bg-[#7C3AED] text-white shadow-[0_0_12px_rgba(124,58,237,0.35)]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  {tab.label}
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
            <option value="views">Mais assistidos</option>
            <option value="date">Recentes</option>
            <option value="az">A–Z</option>
          </select>

          {/* Toggle discreto de Auto-Refresh 30s com timer tabular-nums */}
          <button
            type="button"
            onClick={() => onChangeAutoRefresh(!autoRefresh)}
            title={
              autoRefresh
                ? `Auto-refresh de 30s ativo (próxima atualização em ${autoRefreshCountdownSec}s) — clique para pausar`
                : 'Auto-refresh de 30s pausado — clique para retomar'
            }
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer',
              autoRefresh
                ? 'border-purple-400/25 bg-[#0E1312] text-zinc-200 hover:border-purple-400/40 hover:bg-[#141B19]'
                : 'border-white/[0.05] bg-[#0E1312]/60 text-zinc-500 hover:border-white/[0.12] hover:text-zinc-300'
            )}
          >
            {autoRefresh ? (
              <>
                <span className="text-[10px] font-semibold tracking-wider text-purple-300">
                  AUTO
                </span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-300">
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
                <Pause className="h-3 w-3 text-zinc-500" />
                <span>AUTO OFF</span>
              </>
            )}
          </button>

          {/* Botão Sync manual com ponto esmeralda + spinner + timestamp tabular-nums */}
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => onManualSync?.()}
            title={
              lastUpdated
                ? `Sincronizar agora (última sincronização às ${lastUpdated})`
                : 'Sincronizar agora'
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/[0.09] px-2.5 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white disabled:opacity-60 cursor-pointer"
          >
            {isSyncing ? (
              <RefreshCw className="h-3 w-3 animate-spin text-emerald-300" />
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
            )}
            <span>Sync</span>
            {lastUpdated && (
              <span className="font-mono text-[11px] tabular-nums text-emerald-300/90">
                {lastUpdated}
              </span>
            )}
          </button>
        </div>
      </form>
    </header>
  );
}
