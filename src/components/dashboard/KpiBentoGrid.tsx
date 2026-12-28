'use client';

import React from 'react';
import { ArrowUpRight } from 'lucide-react';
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
  const withRealTraction = clips.filter((c) => (c.view_count || 0) >= 2);
  const candidates = withRealTraction.length > 0 ? withRealTraction : clips;

  return candidates.reduce<ClipItem | null>((best, curr) => {
    if (!best) return curr;
    const currVph = Number(curr.views_per_hour) || 0;
    const bestVph = Number(best.views_per_hour) || 0;
    if (currVph !== bestVph) return currVph > bestVph ? curr : best;
    const currViews = Number(curr.view_count) || 0;
    const bestViews = Number(best.view_count) || 0;
    if (currViews !== bestViews) return currViews > bestViews ? curr : best;
    const currLikes = Number(curr.likes_count) || 0;
    const bestLikes = Number(best.likes_count) || 0;
    if (currLikes !== bestLikes) return currLikes > bestLikes ? curr : best;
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

  const displayedTwitchCount = platformFilter === 'kick' ? 0 : exactTwitchClipsCount;
  const displayedKickCount = platformFilter === 'twitch' ? 0 : exactKickClipsCount;
  const totalMonitoredClips = displayedTwitchCount + displayedKickCount;

  const isTopClipClickable = Boolean(topClip && onSelectTopClip);

  return (
    <section
      aria-label="Métricas do Radar"
      className="grid grid-cols-1 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.06] bg-[#121216] md:grid-cols-3 md:divide-x md:divide-y-0"
    >
      {/* Métrica 1: Canais Online */}
      <div className="flex flex-col justify-between px-4 py-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-500">Canais ao vivo</span>
          {onlineStreams.length > 0 && (
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          )}
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-white">
            {onlineStreams.length}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
            Twitch {twitchOnline} · Kick {kickOnline}
          </span>
        </div>
      </div>

      {/* Métrica 2: Clipe Mais Explosivo */}
      <div
        role={isTopClipClickable ? 'button' : undefined}
        tabIndex={isTopClipClickable ? 0 : undefined}
        onClick={() => {
          if (topClip && onSelectTopClip) onSelectTopClip(topClip);
        }}
        onKeyDown={(e) => {
          if (topClip && onSelectTopClip && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelectTopClip(topClip);
          }
        }}
        title={
          topClip
            ? `${topClip.broadcaster_name} — ${topClip.title}`
            : undefined
        }
        className={cn(
          'group flex flex-col justify-between px-4 py-3.5 transition-colors',
          isTopClipClickable &&
            'cursor-pointer hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/25'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-zinc-500">Clipe mais explosivo</span>
          {isTopClipClickable && (
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-200" />
          )}
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <div className="flex shrink-0 items-baseline gap-1">
            <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-400">
              {topClip ? formatViewsPerHourPtBr(topClip.views_per_hour) : '0'}
            </span>
            <span className="font-mono text-[11px] text-zinc-500">/h</span>
          </div>
          <div className="min-w-0 text-right">
            <div className="truncate text-xs font-medium text-zinc-300">
              {topClip ? topClip.broadcaster_name : 'Sem clipes'}
            </div>
            {topClip && (
              <div className="truncate font-mono text-[10px] tabular-nums text-zinc-500">
                {Number(topClip.view_count || 0).toLocaleString('pt-BR')} views
                {topClipAge ? ` · ${topClipAge}` : ''}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Métrica 3: Total de Clipes Monitorados */}
      <div className="flex flex-col justify-between px-4 py-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-500">Clipes monitorados</span>
          {!isChannelSearch && typeof monitoredChannelsCount === 'number' && monitoredChannelsCount > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-zinc-500">
              {monitoredChannelsCount} canais
            </span>
          )}
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-white">
            {totalMonitoredClips.toLocaleString('pt-BR')}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
            Twitch {displayedTwitchCount.toLocaleString('pt-BR')} · Kick{' '}
            {displayedKickCount.toLocaleString('pt-BR')}
          </span>
        </div>
      </div>
    </section>
  );
}
