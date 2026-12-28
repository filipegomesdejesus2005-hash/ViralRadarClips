'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Film, Info, Play, Smartphone, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformSemanticPill,
  groupLivestreamsForDisplay
} from './PlatformVisuals';
import type { ClipItem, LivestreamItem, PlatformFilter } from '@/types/radar';

interface KpiBentoGridProps {
  livestreams: LivestreamItem[];
  clips: ClipItem[];
  platformFilter?: PlatformFilter;
  totalTwitchClips?: number;
  totalKickClips?: number;
  monitoredChannelsCount?: number;
  followedChannelsCount?: number;
  isChannelSearch?: boolean;
  onSelectTopClip?: (clip: ClipItem) => void;
  onEditTopClip9x16?: (clip: ClipItem) => void;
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

function PlatformSplitBar({
  twitchCount,
  kickCount
}: {
  twitchCount: number;
  kickCount: number;
}) {
  const total = twitchCount + kickCount;
  const twitchPct = total > 0 ? Math.round((twitchCount / total) * 100) : 0;
  const kickPct = total > 0 ? 100 - twitchPct : 0;

  return (
    <div className="inline-flex items-center gap-1.5 text-[11px]">
      <span className="font-mono font-medium tabular-nums text-purple-300">
        T {twitchCount.toLocaleString('pt-BR')}
      </span>
      <div
        aria-hidden="true"
        className="flex h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.08]"
      >
        {total > 0 && (
          <>
            {twitchCount > 0 && (
              <div
                style={{ width: `${twitchPct}%` }}
                className="h-full bg-[#8B5CF6] transition-all duration-300"
              />
            )}
            {kickCount > 0 && (
              <div
                style={{ width: `${kickPct}%` }}
                className="h-full bg-emerald-400 transition-all duration-300"
              />
            )}
          </>
        )}
      </div>
      <span className="font-mono font-medium tabular-nums text-emerald-300">
        K {kickCount.toLocaleString('pt-BR')}
      </span>
    </div>
  );
}

export function KpiBentoGrid({
  livestreams,
  clips,
  platformFilter = 'all',
  totalTwitchClips,
  totalKickClips,
  monitoredChannelsCount,
  followedChannelsCount,
  isChannelSearch = false,
  onSelectTopClip,
  onEditTopClip9x16
}: KpiBentoGridProps) {
  const onlineStreams = useMemo(
    () => livestreams.filter((s) => s.is_live),
    [livestreams]
  );
  const groupedOnline = useMemo(
    () => groupLivestreamsForDisplay(onlineStreams),
    [onlineStreams]
  );
  const filteredOnlineGroups = useMemo(
    () =>
      platformFilter === 'multistream'
        ? groupedOnline.filter((g) => g.platforms.length > 1)
        : groupedOnline,
    [groupedOnline, platformFilter]
  );

  const uniqueLiveStreamersCount = filteredOnlineGroups.length;
  const activeStreamInstancesCount = useMemo(
    () =>
      filteredOnlineGroups.reduce((acc, g) => acc + g.platforms.length, 0),
    [filteredOnlineGroups]
  );
  const totalViewersWatching = useMemo(
    () =>
      filteredOnlineGroups.reduce((acc, g) => acc + g.total_viewer_count, 0),
    [filteredOnlineGroups]
  );

  const twitchOnline = useMemo(
    () =>
      filteredOnlineGroups.filter((g) => Boolean(g.byPlatform.twitch?.is_live))
        .length,
    [filteredOnlineGroups]
  );
  const kickOnline = useMemo(
    () =>
      filteredOnlineGroups.filter((g) => Boolean(g.byPlatform.kick?.is_live))
        .length,
    [filteredOnlineGroups]
  );

  const topClip = pickMostExplosiveClip(clips);
  const topClipAge = formatRelativeClipAge(topClip?.created_at);

  const [thumbFailed, setThumbFailed] = useState(false);
  useEffect(() => {
    setThumbFailed(false);
  }, [topClip?.id, topClip?.thumbnail_url]);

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

  const channelsWithClipsCount = useMemo(() => {
    const set = new Set<string>();
    for (const c of clips) {
      const slug = (c.broadcaster_slug || c.broadcaster_name || '').toLowerCase();
      if (slug) set.add(`${c.platform}:${slug}`);
    }
    return set.size;
  }, [clips]);

  const isTopClipClickable = Boolean(topClip && onSelectTopClip);

  const channelsMetricTooltip = useMemo(() => {
    const verified = monitoredChannelsCount || channelsWithClipsCount;
    if (followedChannelsCount && followedChannelsCount > verified) {
      return `Dos ${followedChannelsCount} canais em SEGUINDO na barra lateral, o radar varreu os ${verified} canais prioritários (ao vivo e mais ativos) no período — ${channelsWithClipsCount} com clipes retornados.`;
    }
    return `${channelsWithClipsCount} canais com clipes ativos entre ${verified} canais verificados neste período.`;
  }, [monitoredChannelsCount, channelsWithClipsCount, followedChannelsCount]);

  return (
    <section
      aria-label="Resumo Compacto do Radar"
      className="grid grid-cols-1 divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 backdrop-blur-md xl:grid-cols-[1.08fr_1.18fr_0.94fr] xl:divide-x xl:divide-y-0"
    >
      {/* Segmento 1: Canais ao vivo + Streams ativas + Total assistindo + Mini barra T/K */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                uniqueLiveStreamersCount > 0
                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)] animate-pulse'
                  : 'bg-zinc-600'
              )}
            />
            <span className="text-sm font-semibold tracking-tight text-white">
              Ao vivo
            </span>
            <span className="rounded-md border border-white/[0.08] bg-[#141B19] px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-white">
              {uniqueLiveStreamersCount}
            </span>
          </div>

          <span className="hidden h-3.5 w-px bg-white/10 sm:inline-block" />

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
            <span>
              <span className="font-mono font-medium tabular-nums text-zinc-200">
                {activeStreamInstancesCount}
              </span>{' '}
              streams ativas
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              <span className="font-mono font-semibold tabular-nums text-emerald-300">
                {totalViewersWatching.toLocaleString('pt-BR')}
              </span>{' '}
              assistindo
            </span>
          </div>
        </div>

        <PlatformSplitBar twitchCount={twitchOnline} kickCount={kickOnline} />
      </div>

      {/* Segmento 2: Clipe mais explosivo (mini-chip compacto e clicável + atalho Estúdio 9:16) */}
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
            ? `Clipe mais explosivo: ${topClip.broadcaster_name} — ${topClip.title}`
            : undefined
        }
        className={cn(
          'group flex items-center justify-between gap-3 px-4 py-2.5 transition-colors',
          isTopClipClickable &&
            'cursor-pointer hover:bg-[#141B19]/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-purple-400/40'
        )}
      >
        {topClip ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              {/* Mini-thumbnail 16:9 clicável */}
              <div className="relative aspect-video h-9 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#141B19]">
                {topClip.thumbnail_url && !thumbFailed ? (
                  <img
                    src={topClip.thumbnail_url}
                    alt={topClip.title}
                    loading="lazy"
                    onError={() => setThumbFailed(true)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                    <Film className="h-3.5 w-3.5" />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity group-hover:opacity-100">
                  <Play className="h-3 w-3 fill-white text-white" />
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                    <Zap className="h-2.5 w-2.5 fill-current" />
                    {formatViewsPerHourPtBr(topClip.views_per_hour)}/h
                  </span>
                  <PlatformSemanticPill platform={topClip.platform} compact />
                  <span className="truncate text-xs font-medium text-zinc-100 group-hover:text-white">
                    {topClip.broadcaster_name}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-zinc-400">
                  <span className="truncate text-zinc-300">{topClip.title}</span>
                  <span className="shrink-0 text-zinc-600">·</span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {formatCompactNumber(topClip.view_count)} views
                  </span>
                  {topClipAge && (
                    <>
                      <span className="shrink-0 text-zinc-600">·</span>
                      <span className="shrink-0 font-mono tabular-nums text-zinc-500">
                        {topClipAge}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {onEditTopClip9x16 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTopClip9x16(topClip);
                }}
                title="Abrir clipe mais explosivo direto no Estúdio 9:16"
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-purple-400/30 bg-[#7C3AED]/20 px-2 text-[11px] font-medium text-purple-200 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
              >
                <Smartphone className="h-3 w-3" />
                9:16
              </button>
            )}
          </>
        ) : (
          <div className="flex items-center gap-2 py-1 text-xs text-zinc-500">
            <Zap className="h-3.5 w-3.5 text-zinc-600" />
            <span>Clipe mais explosivo: aguardando clipes no período</span>
          </div>
        )}
      </div>

      {/* Segmento 3: Clipes monitorados (resumo compacto + tooltip + mini barra T/K) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-zinc-400">Monitorados</span>
          <span className="font-mono text-sm font-semibold tabular-nums text-white">
            {totalMonitoredClips.toLocaleString('pt-BR')}
          </span>
          {!isChannelSearch &&
            (channelsWithClipsCount > 0 || (monitoredChannelsCount ?? 0) > 0) && (
              <span
                title={channelsMetricTooltip}
                className="inline-flex cursor-help items-center gap-1 rounded-md border border-white/[0.06] bg-[#141B19] px-1.5 py-0.5 text-[10px] text-zinc-400 transition hover:border-emerald-400/25 hover:text-zinc-200"
              >
                <span className="font-mono tabular-nums text-zinc-200">
                  {channelsWithClipsCount > 0
                    ? channelsWithClipsCount
                    : monitoredChannelsCount}
                </span>
                <span>canais com clipes</span>
                <Info className="h-2.5 w-2.5 text-zinc-500" />
              </span>
            )}
        </div>

        <PlatformSplitBar
          twitchCount={displayedTwitchCount}
          kickCount={displayedKickCount}
        />
      </div>
    </section>
  );
}
