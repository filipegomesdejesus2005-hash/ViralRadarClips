'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ExternalLink,
  Grid2x2,
  LayoutGrid,
  List,
  Scissors
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformSemanticPill,
  ResilientThumbnail,
  StreamerAvatar,
  groupLivestreamsForDisplay,
  isReliableMultistreamMatch,
  type GroupedLivestreamItem
} from './PlatformVisuals';
import type {
  FollowedChannel,
  LiveViewDensity,
  LivestreamItem,
  Platform,
  PlatformFilter,
  SortMode
} from '@/types/radar';

const DENSITY_STORAGE_KEY = 'vr_live_density';

interface LivestreamsGridProps {
  streams: LivestreamItem[];
  followedChannels?: FollowedChannel[];
  platformFilter?: PlatformFilter;
  sortBy?: SortMode;
  filterQuery?: string;
  onSelectChannelClips: (
    slug: string,
    platform: Platform | 'both',
    groupKey?: string,
    group?: GroupedLivestreamItem
  ) => void;
}

function getExplicitClipsCount(group: GroupedLivestreamItem): number | null {
  let sum = 0;
  let hasAny = false;
  for (const p of group.platforms) {
    const st = group.byPlatform[p];
    const candidate = (st as (LivestreamItem & { clips_count?: unknown }) | undefined)
      ?.clips_count;
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) {
      sum += candidate;
      hasAny = true;
    }
  }
  return hasAny ? sum : null;
}

function formatLiveUptime(startedAt?: string | null): string | null {
  if (!startedAt) return null;
  const ms = new Date(startedAt).getTime();
  if (Number.isNaN(ms)) return null;
  const totalMin = Math.max(1, Math.floor((Date.now() - ms) / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function CompactPlatformTag({
  platform,
  href
}: {
  platform: Platform;
  href: string;
}) {
  const isKick = platform === 'kick';
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Abrir transmissão ao vivo na ${isKick ? 'Kick' : 'Twitch'}`}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none transition hover:brightness-125',
        isKick
          ? 'border-emerald-500/25 bg-emerald-500/15 text-emerald-300'
          : 'border-purple-500/25 bg-purple-500/15 text-purple-300'
      )}
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          isKick ? 'bg-emerald-400' : 'bg-purple-400'
        )}
      />
      <span>{isKick ? 'K' : 'T'}</span>
    </a>
  );
}

function StreamCardStandard({
  group,
  onOpenDrawer
}: {
  group: GroupedLivestreamItem;
  onOpenDrawer: (group: GroupedLivestreamItem) => void;
}) {
  const st = group.primary;
  const isMulti = group.platforms.length > 1;
  const twitchStream = group.byPlatform.twitch;
  const kickStream = group.byPlatform.kick;
  const explicitClipsCount = getExplicitClipsCount(group);
  const uptime = group.is_live ? formatLiveUptime(st.started_at) : null;

  const twitchViewers = Number(twitchStream?.viewer_count || 0);
  const kickViewers = Number(kickStream?.viewer_count || 0);
  const twitchRatioPct =
    isMulti && group.total_viewer_count > 0
      ? Math.round((twitchViewers / group.total_viewer_count) * 100)
      : 50;

  return (
    <article
      onClick={() => onOpenDrawer(group)}
      className="group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 backdrop-blur-md transition-all duration-200 hover:border-emerald-400/22 hover:bg-[#141B19]/85"
    >
      {/* Thumbnail 16:9 */}
      <div className="relative aspect-video w-full overflow-hidden bg-[#0A0E0D]">
        <ResilientThumbnail
          src={st.thumbnail_url}
          alt={st.title || st.streamer_name}
          fallbackAvatar={st.profile_picture}
          kind="stream"
          offline={!group.is_live}
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
        />

        {group.is_live ? (
          <>
            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
              LIVE
            </span>

            {isMulti ? (
              <span className="absolute top-2.5 right-2.5 inline-flex items-center rounded-md border border-purple-400/30 bg-black/60 px-2 py-0.5 text-[10px] font-medium text-purple-200 backdrop-blur-md">
                Multistream
              </span>
            ) : uptime ? (
              <span className="absolute top-2.5 right-2.5 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-200 backdrop-blur-md">
                {uptime}
              </span>
            ) : null}

            <div className="absolute inset-x-2.5 bottom-2.5 flex flex-wrap items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[11px] text-zinc-100 backdrop-blur-md">
                <span className="font-mono font-semibold tabular-nums">
                  {formatCompactNumber(group.total_viewer_count)}
                </span>
                <span className="text-[10px] text-zinc-300">assistindo</span>
              </span>

              {isMulti && twitchStream && kickStream && (
                <span
                  title={`Twitch: ${twitchViewers.toLocaleString('pt-BR')} · Kick: ${kickViewers.toLocaleString('pt-BR')}`}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums backdrop-blur-md"
                >
                  <span className="inline-flex items-center gap-1 text-purple-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                    {formatCompactNumber(twitchViewers)}
                  </span>
                  <span className="text-zinc-500">+</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {formatCompactNumber(kickViewers)}
                  </span>
                </span>
              )}
            </div>

            {/* Mini barra proporcional multistream na borda inferior da thumbnail */}
            {isMulti && group.total_viewer_count > 0 && (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 flex h-[3px] w-full bg-black/60"
              >
                <div
                  style={{ width: `${twitchRatioPct}%` }}
                  className="h-full bg-[#8B5CF6]"
                />
                <div
                  style={{ width: `${100 - twitchRatioPct}%` }}
                  className="h-full bg-emerald-400"
                />
              </div>
            )}
          </>
        ) : (
          <span className="absolute top-2.5 left-2.5 inline-flex items-center rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[10px] font-medium text-zinc-400 backdrop-blur-md">
            Offline
          </span>
        )}

        {/* Link externo rápido para abrir a live em nova aba */}
        <a
          href={st.stream_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={`Abrir live de ${st.streamer_name} em nova aba`}
          aria-label={`Abrir live de ${st.streamer_name}`}
          className="absolute right-2.5 bottom-2.5 z-10 hidden h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-black/65 text-zinc-200 opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:text-white sm:flex"
          style={isMulti ? { bottom: '2.15rem' } : undefined}
        >
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* Rodapé do Card */}
      <div className="flex items-center justify-between gap-2.5 p-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <StreamerAvatar
            src={st.profile_picture}
            name={st.streamer_name}
            platform={st.platform}
            platforms={group.platforms}
            offline={!group.is_live}
            ringClassName="ring-[#0E1312]"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                title={st.title || st.streamer_name}
                className="truncate text-[13px] font-semibold text-zinc-100 transition-colors group-hover:text-white"
              >
                {st.streamer_name}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {group.platforms.map((plat) => (
                  <CompactPlatformTag
                    key={plat}
                    platform={plat}
                    href={group.byPlatform[plat]?.stream_url || st.stream_url}
                  />
                ))}
              </div>
            </div>
            <p
              title={st.title || st.category || undefined}
              className="mt-0.5 truncate text-xs text-zinc-400"
            >
              {group.is_live
                ? st.category || st.title || 'Ao vivo'
                : st.category || 'Canal offline'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDrawer(group);
          }}
          className="inline-flex h-7.5 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400/20 bg-[#141B19] px-2.5 text-xs font-medium text-zinc-100 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white cursor-pointer"
        >
          <Scissors className="h-3 w-3 text-emerald-300" />
          <span>Clipes</span>
          {explicitClipsCount !== null && (
            <span className="rounded bg-white/10 px-1 py-0.2 font-mono text-[10px] tabular-nums text-zinc-200">
              {explicitClipsCount}
            </span>
          )}
        </button>
      </div>
    </article>
  );
}

function StreamCardCompact({
  group,
  onOpenDrawer
}: {
  group: GroupedLivestreamItem;
  onOpenDrawer: (group: GroupedLivestreamItem) => void;
}) {
  const st = group.primary;

  return (
    <article
      onClick={() => onOpenDrawer(group)}
      className="group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0E1312]/90 transition-all hover:border-emerald-400/25 hover:bg-[#141B19]"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[#0A0E0D]">
        <ResilientThumbnail
          src={st.thumbnail_url}
          alt={st.title || st.streamer_name}
          fallbackAvatar={st.profile_picture}
          kind="stream"
          offline={!group.is_live}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent"
        />
        {group.is_live && (
          <>
            <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded border border-white/10 bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              LIVE
            </span>
            <span className="absolute bottom-1.5 left-1.5 rounded border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white backdrop-blur-md">
              {formatCompactNumber(group.total_viewer_count)}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-1.5 px-2.5 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <div className="flex shrink-0 items-center gap-0.5">
              {group.platforms.map((p) => (
                <span
                  key={p}
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    p === 'kick' ? 'bg-emerald-400' : 'bg-purple-400'
                  )}
                />
              ))}
            </div>
            <span className="truncate text-xs font-medium text-zinc-100 group-hover:text-white">
              {st.streamer_name}
            </span>
          </div>
          <p className="truncate text-[11px] text-zinc-500">
            {st.category || st.title || (group.is_live ? 'Ao vivo' : 'Offline')}
          </p>
        </div>
        <Scissors className="h-3 w-3 shrink-0 text-zinc-500 transition group-hover:text-emerald-300" />
      </div>
    </article>
  );
}

function StreamRowList({
  group,
  onOpenDrawer
}: {
  group: GroupedLivestreamItem;
  onOpenDrawer: (group: GroupedLivestreamItem) => void;
}) {
  const st = group.primary;
  const isMulti = group.platforms.length > 1;
  const twitchStream = group.byPlatform.twitch;
  const kickStream = group.byPlatform.kick;
  const explicitClipsCount = getExplicitClipsCount(group);

  return (
    <div
      onClick={() => onOpenDrawer(group)}
      className="group flex cursor-pointer flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#141B19]"
    >
      {/* Mini-thumb + Streamer + Categoria */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg border border-white/[0.07] bg-[#0A0E0D]">
          <ResilientThumbnail
            src={st.thumbnail_url}
            alt={st.title || st.streamer_name}
            fallbackAvatar={st.profile_picture}
            kind="stream"
            offline={!group.is_live}
          />
          {group.is_live && (
            <span className="absolute top-1 left-1 flex h-3.5 items-center gap-1 rounded bg-black/65 px-1 text-[8px] font-semibold uppercase text-white backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              LIVE
            </span>
          )}
        </div>

        <StreamerAvatar
          src={st.profile_picture}
          name={st.streamer_name}
          platform={st.platform}
          platforms={group.platforms}
          size="sm"
          offline={!group.is_live}
          ringClassName="ring-[#0E1312]"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-zinc-100 group-hover:text-white">
              {st.streamer_name}
            </span>
            {group.platforms.map((plat) => (
              <PlatformSemanticPill key={plat} platform={plat} compact />
            ))}
            {isMulti && (
              <span className="rounded border border-purple-400/25 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-200">
                Multistream
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-zinc-400">
            {st.category ? `${st.category}${st.title ? ` · ${st.title}` : ''}` : st.title || 'Sem categoria'}
          </p>
        </div>
      </div>

      {/* Viewers + Contagem de Clipes + Ações */}
      <div className="flex shrink-0 items-center gap-3">
        {group.is_live ? (
          <div className="text-right">
            <div className="font-mono text-xs font-semibold tabular-nums text-white">
              {group.total_viewer_count.toLocaleString('pt-BR')}{' '}
              <span className="font-sans text-[11px] font-normal text-zinc-400">
                assistindo
              </span>
            </div>
            {isMulti && twitchStream && kickStream && (
              <div className="font-mono text-[10px] tabular-nums text-zinc-400">
                <span className="text-purple-300">
                  T {formatCompactNumber(twitchStream.viewer_count)}
                </span>
                {' · '}
                <span className="text-emerald-300">
                  K {formatCompactNumber(kickStream.viewer_count)}
                </span>
              </div>
            )}
          </div>
        ) : (
          <span className="text-xs text-zinc-500">Offline</span>
        )}

        {explicitClipsCount !== null && (
          <span className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] tabular-nums text-zinc-300">
            {explicitClipsCount} clipes
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDrawer(group);
          }}
          className="inline-flex h-7.5 items-center gap-1.5 rounded-xl border border-emerald-400/20 bg-[#141B19] px-2.5 text-xs font-medium text-zinc-100 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white cursor-pointer"
        >
          <Scissors className="h-3 w-3 text-emerald-300" />
          Clipes
        </button>

        <a
          href={st.stream_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={`Abrir canal de ${st.streamer_name} em nova aba`}
          aria-label={`Abrir canal de ${st.streamer_name}`}
          className="flex h-7.5 w-7.5 items-center justify-center rounded-xl border border-white/[0.06] bg-[#141B19] text-zinc-400 transition hover:border-white/[0.15] hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

export function LivestreamsGrid({
  streams,
  followedChannels = [],
  platformFilter = 'all',
  sortBy = 'velocity',
  filterQuery = '',
  onSelectChannelClips
}: LivestreamsGridProps) {
  const [density, setDensity] = useState<LiveViewDensity>('cards');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  // Seção Offline recolhida por padrão
  const [offlineExpanded, setOfflineExpanded] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
      if (saved === 'cards' || saved === 'compact' || saved === 'list') {
        setDensity(saved);
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  function handleChangeDensity(next: LiveViewDensity) {
    setDensity(next);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  // Consolida streams e canais offline seguidos
  const mergedStreams = useMemo(() => {
    const base = [...streams];
    for (const fc of followedChannels) {
      if (fc.is_live) continue;
      const slug = fc.slug || fc.login || '';
      if (!slug) continue;
      const alreadyPresent = base.some(
        (s) =>
          (s.platform === fc.platform &&
            s.slug.toLowerCase() === slug.toLowerCase()) ||
          isReliableMultistreamMatch(
            { platform: s.platform, slug: s.slug, name: s.streamer_name },
            { platform: fc.platform, slug, name: fc.name }
          )
      );
      if (!alreadyPresent) {
        const url =
          fc.profile_url ||
          (fc.platform === 'kick'
            ? `https://kick.com/${slug}`
            : `https://twitch.tv/${slug}`);
        base.push({
          platform: fc.platform,
          id: `offline-${fc.platform}-${slug}`,
          broadcaster_user_id: fc.broadcaster_user_id ?? fc.id ?? null,
          slug,
          streamer_name: fc.name,
          profile_picture: fc.avatar || '',
          thumbnail_url: '',
          title: '',
          category: '',
          viewer_count: 0,
          is_live: false,
          started_at: null,
          stream_url: url,
          profile_url: url,
          is_followed: true
        });
      }
    }
    return base;
  }, [streams, followedChannels]);

  const grouped = useMemo(
    () => groupLivestreamsForDisplay(mergedStreams),
    [mergedStreams]
  );

  // Categorias reais presentes nas streams ao vivo
  const liveCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of grouped) {
      if (!g.is_live) continue;
      const cat = (g.primary.category || '').trim();
      if (cat) counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [grouped]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !liveCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [liveCategories, selectedCategory]);

  const normalizedQuery = filterQuery.trim().toLowerCase();

  const applyFiltersAndSort = useMemo(() => {
    return (items: GroupedLivestreamItem[]) => {
      let list = items;

      if (platformFilter === 'multistream') {
        list = list.filter((g) => g.platforms.length > 1);
      } else if (platformFilter === 'twitch' || platformFilter === 'kick') {
        list = list.filter((g) => g.platforms.includes(platformFilter));
      }

      if (selectedCategory !== 'all') {
        list = list.filter(
          (g) => (g.primary.category || '').trim() === selectedCategory
        );
      }

      if (normalizedQuery) {
        list = list.filter((g) => {
          const st = g.primary;
          return (
            st.streamer_name.toLowerCase().includes(normalizedQuery) ||
            st.slug.toLowerCase().includes(normalizedQuery) ||
            (st.category || '').toLowerCase().includes(normalizedQuery) ||
            (st.title || '').toLowerCase().includes(normalizedQuery)
          );
        });
      }

      const sorted = [...list];
      if (sortBy === 'az') {
        sorted.sort((a, b) =>
          a.primary.streamer_name.localeCompare(b.primary.streamer_name, 'pt-BR')
        );
      } else if (sortBy === 'date') {
        sorted.sort((a, b) => {
          const ta = a.primary.started_at ? new Date(a.primary.started_at).getTime() : 0;
          const tb = b.primary.started_at ? new Date(b.primary.started_at).getTime() : 0;
          return tb - ta || b.total_viewer_count - a.total_viewer_count;
        });
      } else {
        sorted.sort((a, b) => b.total_viewer_count - a.total_viewer_count);
      }

      return sorted;
    };
  }, [platformFilter, selectedCategory, normalizedQuery, sortBy]);

  // Separação estrita: "Ao vivo" exibe exclusivamente canais ao vivo
  const liveGroups = useMemo(
    () => applyFiltersAndSort(grouped.filter((g) => g.is_live)),
    [grouped, applyFiltersAndSort]
  );

  const offlineGroups = useMemo(
    () => applyFiltersAndSort(grouped.filter((g) => !g.is_live)),
    [grouped, applyFiltersAndSort]
  );

  if (grouped.length === 0) {
    return null;
  }

  function handleOpenGroupDrawer(group: GroupedLivestreamItem) {
    const isMulti = group.platforms.length > 1;
    onSelectChannelClips(
      group.primary.slug,
      isMulti ? 'both' : group.primary.platform,
      group.key,
      group
    );
  }

  const renderGroupCollection = (items: GroupedLivestreamItem[]) => {
    if (density === 'list') {
      return (
        <div className="divide-y divide-white/[0.05] overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 backdrop-blur-md">
          {items.map((group) => (
            <StreamRowList
              key={group.key}
              group={group}
              onOpenDrawer={handleOpenGroupDrawer}
            />
          ))}
        </div>
      );
    }

    if (density === 'compact') {
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {items.map((group) => (
            <StreamCardCompact
              key={group.key}
              group={group}
              onOpenDrawer={handleOpenGroupDrawer}
            />
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((group) => (
          <StreamCardStandard
            key={group.key}
            group={group}
            onOpenDrawer={handleOpenGroupDrawer}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Seção 1: Exclusivamente canais AO VIVO + Switcher de 3 Densidades */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-white">Ao vivo</h2>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-zinc-200">
              {liveGroups.length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              )}
              {liveGroups.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveCategories.length > 1 && (
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filtrar por categoria"
                className="h-8 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2.5 text-xs font-medium text-zinc-300 outline-none transition hover:border-emerald-400/20 hover:bg-[#141B19] hover:text-white cursor-pointer"
              >
                <option value="all">Todas categorias</option>
                {liveCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            {/* Switcher de 3 Densidades: Cards | Compacto | Lista */}
            <div
              role="group"
              aria-label="Densidade de visualização"
              className="inline-flex h-8 items-center rounded-lg border border-white/[0.06] bg-[#0E1312] p-0.5"
            >
              {(
                [
                  { id: 'cards', label: 'Cards', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
                  { id: 'compact', label: 'Compacto', icon: <Grid2x2 className="h-3.5 w-3.5" /> },
                  { id: 'list', label: 'Lista', icon: <List className="h-3.5 w-3.5" /> }
                ] as const
              ).map((opt) => {
                const active = density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChangeDensity(opt.id)}
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition cursor-pointer',
                      active
                        ? 'bg-[#141B19] text-white ring-1 ring-white/[0.10]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    )}
                  >
                    {opt.icon}
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {liveGroups.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 px-5 py-7 text-center text-xs text-zinc-400 backdrop-blur-md">
            {platformFilter === 'multistream'
              ? 'Nenhum canal seguido está fazendo multistream (Twitch + Kick) neste momento.'
              : normalizedQuery
                ? `Nenhuma live encontrada para "${filterQuery}".`
                : 'Nenhum canal seguido está ao vivo neste momento.'}
          </div>
        ) : (
          renderGroupCollection(liveGroups)
        )}
      </section>

      {/* Seção 2: Offline (N) separada e recolhida por padrão */}
      {offlineGroups.length > 0 && (
        <section className="space-y-3 border-t border-white/[0.05] pt-4">
          <button
            type="button"
            onClick={() => setOfflineExpanded((prev) => !prev)}
            aria-expanded={offlineExpanded}
            className="group inline-flex items-center gap-2 rounded-lg px-1 py-1 text-left transition cursor-pointer"
          >
            <span className="text-xs font-semibold tracking-tight text-zinc-400 transition group-hover:text-zinc-200">
              Offline
            </span>
            <span className="rounded-md border border-white/[0.06] bg-[#0E1312] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-400">
              ({offlineGroups.length})
            </span>
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 group-hover:text-zinc-300',
                offlineExpanded && 'rotate-180'
              )}
            />
          </button>

          {offlineExpanded && renderGroupCollection(offlineGroups.slice(0, 24))}
        </section>
      )}
    </div>
  );
}
