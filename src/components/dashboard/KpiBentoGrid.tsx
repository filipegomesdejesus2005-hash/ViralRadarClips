'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Film, Info, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PlatformSemanticPill } from './PlatformVisuals';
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
    <div className="space-y-2">
      <div
        aria-hidden="true"
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]"
      >
        {total > 0 && (
          <>
            {twitchCount > 0 && (
              <div
                style={{ width: `${twitchPct}%` }}
                className="h-full bg-purple-500 transition-all duration-300"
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

      <div className="flex items-center justify-between text-[11px] text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
          <span>Twitch</span>
          <span className="font-mono font-medium tabular-nums text-zinc-200">
            {twitchCount.toLocaleString('pt-BR')}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Kick</span>
          <span className="font-mono font-medium tabular-nums text-zinc-200">
            {kickCount.toLocaleString('pt-BR')}
          </span>
        </span>
      </div>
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
  onSelectTopClip
}: KpiBentoGridProps) {
  const onlineStreams = livestreams.filter((s) => s.is_live);
  const twitchOnline = onlineStreams.filter((s) => s.platform === 'twitch').length;
  const kickOnline = onlineStreams.filter((s) => s.platform === 'kick').length;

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
      return `Dos ${followedChannelsCount} canais seguidos na barra lateral, o radar varreu os ${verified} canais prioritários (ao vivo e mais ativos) no período — ${channelsWithClipsCount} com clipes retornados.`;
    }
    return `${channelsWithClipsCount} canais com clipes ativos entre ${verified} canais verificados neste período.`;
  }, [monitoredChannelsCount, channelsWithClipsCount, followedChannelsCount]);

  return (
    <section
      aria-label="Métricas do Radar"
      className="grid grid-cols-1 gap-3.5 md:grid-cols-3"
    >
      {/* KPI 1: Canais ao vivo */}
      <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#111114] p-4 transition-colors hover:border-white/[0.12]">
        <div>
          <div className="flex h-5 items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Canais ao vivo</span>
            {onlineStreams.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/20 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                Live
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold leading-none tracking-tight tabular-nums text-white">
              {onlineStreams.length}
            </span>
            <span className="text-xs text-zinc-500">transmissões ativas</span>
          </div>
        </div>

        <div className="mt-4">
          <PlatformSplitBar twitchCount={twitchOnline} kickCount={kickOnline} />
        </div>
      </div>

      {/* KPI 2: Clipe mais explosivo (com mini thumbnail clicável à direita) */}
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
            ? `Assistir: ${topClip.broadcaster_name} — ${topClip.title}`
            : undefined
        }
        className={cn(
          'group flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#111114] p-4 transition-colors hover:border-white/[0.12]',
          isTopClipClickable &&
            'cursor-pointer hover:bg-[#18181B]/65 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25'
        )}
      >
        <div className="flex h-5 items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-400">Clipe mais explosivo</span>
          <div className="flex items-center gap-1.5">
            {topClip && <PlatformSemanticPill platform={topClip.platform} compact />}
            {isTopClipClickable && (
              <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
            )}
          </div>
        </div>

        <div className="mt-2.5 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-semibold leading-none tracking-tight tabular-nums text-white">
                {topClip ? formatViewsPerHourPtBr(topClip.views_per_hour) : '0'}
              </span>
              <span className="text-xs font-medium text-zinc-500">views/h</span>
            </div>

            <div className="mt-3 space-y-0.5">
              <div className="truncate text-xs font-medium text-zinc-200 group-hover:text-white">
                {topClip
                  ? `${topClip.broadcaster_name} — ${topClip.title}`
                  : 'Aguardando clipes no período'}
              </div>
              {topClip && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                  <span>
                    <span className="font-mono tabular-nums text-zinc-300">
                      {Number(topClip.view_count || 0).toLocaleString('pt-BR')}
                    </span>{' '}
                    views
                  </span>
                  {topClipAge && (
                    <>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{topClipAge}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Mini thumbnail 16:9 clicável do clipe mais explosivo */}
          {topClip && (
            <div className="relative aspect-video w-24 shrink-0 self-end overflow-hidden rounded-lg border border-white/10 bg-[#18181B] sm:w-28">
              {topClip.thumbnail_url && !thumbFailed ? (
                <img
                  src={topClip.thumbnail_url}
                  alt={topClip.title}
                  loading="lazy"
                  onError={() => setThumbFailed(true)}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#18181B] text-zinc-500">
                  <Film className="h-4 w-4" />
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md">
                  <Play className="ml-0.5 h-3 w-3 fill-current" />
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* KPI 3: Clipes monitorados */}
      <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#111114] p-4 transition-colors hover:border-white/[0.12]">
        <div>
          <div className="flex h-5 items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">Clipes monitorados</span>
            {!isChannelSearch && (channelsWithClipsCount > 0 || (monitoredChannelsCount ?? 0) > 0) && (
              <span
                title={channelsMetricTooltip}
                className="inline-flex cursor-help items-center gap-1 rounded-md border border-white/[0.06] bg-[#18181B] px-1.5 py-0.5 text-[11px] text-zinc-400 transition hover:border-white/[0.14] hover:text-zinc-200"
              >
                <span className="font-mono tabular-nums text-zinc-300">
                  {channelsWithClipsCount > 0
                    ? channelsWithClipsCount
                    : monitoredChannelsCount}
                </span>
                <span>
                  {channelsWithClipsCount > 0
                    ? 'canais com clipes'
                    : 'canais verificados'}
                </span>
                <Info className="h-3 w-3 text-zinc-500" />
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold leading-none tracking-tight tabular-nums text-white">
              {totalMonitoredClips.toLocaleString('pt-BR')}
            </span>
            <span className="text-xs text-zinc-500">
              {isChannelSearch ? 'no canal buscado' : 'no período selecionado'}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <PlatformSplitBar
            twitchCount={displayedTwitchCount}
            kickCount={displayedKickCount}
          />
        </div>
      </div>
    </section>
  );
}
