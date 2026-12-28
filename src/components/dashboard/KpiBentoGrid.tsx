'use client';

import React from 'react';
import { ArrowUpRight, Flame, Film, Radio } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ClipItem, LivestreamItem, PlatformFilter } from '@/types/radar';

interface KpiBentoGridProps {
  livestreams: LivestreamItem[];
  clips: ClipItem[];
  platformFilter?: PlatformFilter;
  totalTwitchClips?: number;
  totalKickClips?: number;
  monitoredChannelsCount?: number;
  isChannelSearch?: boolean;
  onSelectTopClip?: (clip: ClipItem) => void;
}

function formatViewsPerHourPtBr(value: number): string {
  const safe = Number(value) || 0;
  if (safe <= 0) return '0';
  if (safe < 10 && !Number.isInteger(safe)) {
    return safe.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }
  return Math.round(safe).toLocaleString('pt-BR');
}

function formatRelativeClipAge(createdAt?: string | null): string | null {
  if (!createdAt) return null;
  const ms = new Date(createdAt).getTime();
  if (Number.isNaN(ms)) return null;
  const diffMin = Math.max(1, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 60) return `há ${diffMin}min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `há ${diffDays}d`;
}

function pickMostExplosiveClip(clips: ClipItem[]): ClipItem | null {
  if (clips.length === 0) return null;
  // Evita que auto-views isoladas (1 view) ganhem destaque quando houver clipes com tração real (>= 2 views)
  const withRealTraction = clips.filter((c) => (c.view_count || 0) >= 2);
  const candidates = withRealTraction.length > 0 ? withRealTraction : clips;

  return candidates.reduce<ClipItem | null>((best, curr) => {
    if (!best) return curr;
    const currVph = Number(curr.views_per_hour) || 0;
    const bestVph = Number(best.views_per_hour) || 0;
    if (currVph !== bestVph) {
      return currVph > bestVph ? curr : best;
    }
    const currViews = Number(curr.view_count) || 0;
    const bestViews = Number(best.view_count) || 0;
    if (currViews !== bestViews) {
      return currViews > bestViews ? curr : best;
    }
    const currLikes = Number(curr.likes_count) || 0;
    const bestLikes = Number(best.likes_count) || 0;
    if (currLikes !== bestLikes) {
      return currLikes > bestLikes ? curr : best;
    }
    const currTs = new Date(curr.created_at || 0).getTime();
    const bestTs = new Date(best.created_at || 0).getTime();
    return currTs > bestTs ? curr : best;
  }, null);
}

export function KpiBentoGrid({
  livestreams,
  clips,
  platformFilter = 'all',
  totalTwitchClips,
  totalKickClips,
  monitoredChannelsCount,
  isChannelSearch = false,
  onSelectTopClip
}: KpiBentoGridProps) {
  const onlineStreams = livestreams.filter((s) => s.is_live);
  const twitchOnline = onlineStreams.filter((s) => s.platform === 'twitch').length;
  const kickOnline = onlineStreams.filter((s) => s.platform === 'kick').length;

  const topClip = pickMostExplosiveClip(clips);
  const topClipAge = formatRelativeClipAge(topClip?.created_at);

  const twitchInList = clips.filter((c) => c.platform === 'twitch').length;
  const kickInList = clips.filter((c) => c.platform === 'kick').length;

  const exactTwitchClipsCount = isChannelSearch
    ? twitchInList
    : Math.max(twitchInList, totalTwitchClips ?? 0);
  const exactKickClipsCount = isChannelSearch
    ? kickInList
    : Math.max(kickInList, totalKickClips ?? 0);

  const displayedTwitchCount =
    platformFilter === 'kick' ? 0 : exactTwitchClipsCount;
  const displayedKickCount =
    platformFilter === 'twitch' ? 0 : exactKickClipsCount;
  const totalMonitoredClips = displayedTwitchCount + displayedKickCount;

  const isTopClipClickable = Boolean(topClip && onSelectTopClip);

  return (
    <section
      aria-label="Métricas do Radar"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* KPI 1: Canais Online Agora (brilho ambiente vermelho/rosa) */}
      <div className="group relative overflow-hidden rounded-lg border border-white/10 bg-[#18181b] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-500/35">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(244,63,94,0.09)_0%,transparent_58%)]"
        />
        <div className="relative flex items-center justify-between">
          <span className="text-xs font-medium tracking-wide text-zinc-400">
            Canais Online Agora
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.15)]">
            <Radio className="h-4 w-4" />
          </span>
        </div>
        <div className="relative mt-3 flex items-baseline gap-2.5">
          <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
            {onlineStreams.length}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
            {onlineStreams.length > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
            )}
            ao vivo
          </span>
        </div>
        <div className="relative mt-3 flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-violet-300">Twitch: {twitchOnline}</span>
          <span className="text-zinc-700">•</span>
          <span className="text-emerald-400">Kick: {kickOnline}</span>
        </div>
      </div>

      {/* KPI 2: Clipe Mais Explosivo (Destaque Principal + Clicável + Borda Gradiente Verde/Roxo) */}
      <div
        role={isTopClipClickable ? 'button' : undefined}
        tabIndex={isTopClipClickable ? 0 : undefined}
        onClick={() => {
          if (topClip && onSelectTopClip) onSelectTopClip(topClip);
        }}
        onKeyDown={(e) => {
          if (
            topClip &&
            onSelectTopClip &&
            (e.key === 'Enter' || e.key === ' ')
          ) {
            e.preventDefault();
            onSelectTopClip(topClip);
          }
        }}
        title={
          topClip
            ? `Assistir clipe mais explosivo: ${topClip.broadcaster_name} — ${topClip.title}`
            : undefined
        }
        className={cn(
          'group relative rounded-lg bg-gradient-to-br from-[#9146ff]/60 via-white/10 to-[#53fc18]/60 p-px transition-all duration-200',
          isTopClipClickable &&
            'cursor-pointer hover:-translate-y-0.5 hover:from-[#9146ff] hover:via-[#9146ff]/30 hover:to-[#53fc18] hover:shadow-[0_14px_34px_-12px_rgba(16,185,129,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60'
        )}
      >
        <div className="relative h-full overflow-hidden rounded-[7px] bg-[#18181b] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(16,185,129,0.10)_0%,rgba(139,92,246,0.05)_42%,transparent_68%)]"
          />
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium tracking-wide text-zinc-300">
                Clipe Mais Explosivo
              </span>
              {topClip && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                  Top #1
                </span>
              )}
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.18)]">
              <Flame className="h-4 w-4" />
            </span>
          </div>

          <div className="relative mt-3 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-emerald-400">
                {topClip ? formatViewsPerHourPtBr(topClip.views_per_hour) : '0'}
              </span>
              <span className="font-mono text-xs text-zinc-400">views/h</span>
            </div>

            {isTopClipClickable && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-300/80 opacity-80 transition group-hover:translate-x-0.5 group-hover:text-emerald-300 group-hover:opacity-100">
                Assistir
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          <div className="relative mt-2.5 space-y-1">
            <div className="truncate text-xs font-medium text-zinc-300 group-hover:text-white transition-colors">
              {topClip
                ? `${topClip.broadcaster_name} — ${topClip.title}`
                : 'Aguardando clipes no período'}
            </div>
            {topClip && (
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-zinc-400">
                <span
                  className={cn(
                    'font-semibold',
                    topClip.platform === 'kick' ? 'text-emerald-400' : 'text-violet-300'
                  )}
                >
                  {topClip.platform === 'kick' ? 'Kick' : 'Twitch'}
                </span>
                <span className="text-zinc-700">•</span>
                <span>
                  {Number(topClip.view_count || 0).toLocaleString('pt-BR')} views totais
                </span>
                {topClipAge && (
                  <>
                    <span className="text-zinc-700">•</span>
                    <span className="text-zinc-500">{topClipAge}</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI 3: Total de Clipes Monitorados (brilho ambiente roxo) */}
      <div className="group relative overflow-hidden rounded-lg border border-white/10 bg-[#18181b] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-500/40">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(139,92,246,0.10)_0%,transparent_58%)]"
        />
        <div className="relative flex items-center justify-between">
          <span className="text-xs font-medium tracking-wide text-zinc-400">
            Total de Clipes Monitorados
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/12 text-violet-300 shadow-[0_0_16px_rgba(139,92,246,0.18)]">
            <Film className="h-4 w-4" />
          </span>
        </div>
        <div className="relative mt-3 flex items-baseline gap-2">
          <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
            {totalMonitoredClips.toLocaleString('pt-BR')}
          </span>
          <span className="text-xs font-medium text-zinc-400">
            {isChannelSearch ? 'no canal' : 'no período'}
          </span>
        </div>
        <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-violet-300">
            Twitch: {displayedTwitchCount.toLocaleString('pt-BR')}
          </span>
          <span className="text-zinc-700">•</span>
          <span className="text-emerald-400">
            Kick: {displayedKickCount.toLocaleString('pt-BR')}
          </span>
          {!isChannelSearch && typeof monitoredChannelsCount === 'number' && monitoredChannelsCount > 0 && (
            <>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-500">{monitoredChannelsCount} canais</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
