'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformHoverFrame,
  PlatformSemanticPill,
  ResilientThumbnail,
  StreamerAvatar,
  groupLivestreamsForDisplay,
  isReliableMultistreamMatch,
  type GroupedLivestreamItem
} from './PlatformVisuals';
import type { FollowedChannel, LivestreamItem, Platform } from '@/types/radar';

interface LivestreamsGridProps {
  streams: LivestreamItem[];
  followedChannels?: FollowedChannel[];
  defaultExpandOffline?: boolean;
  onSelectChannelClips: (
    slug: string,
    platform: Platform | 'both',
    groupKey?: string
  ) => void;
}

function getExplicitClipsCount(stream: LivestreamItem): number | null {
  const candidate = (stream as LivestreamItem & { clips_count?: unknown }).clips_count;
  return typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0
    ? candidate
    : null;
}

function StreamCard({
  group,
  onSelectChannelClips
}: {
  group: GroupedLivestreamItem;
  onSelectChannelClips: (
    slug: string,
    platform: Platform | 'both',
    groupKey?: string
  ) => void;
}) {
  const st = group.primary;
  const isMulti = group.platforms.length > 1;
  const twitchStream = group.byPlatform.twitch;
  const kickStream = group.byPlatform.kick;
  const explicitClipsCount = getExplicitClipsCount(st);

  const viewersBreakdownTitle = isMulti
    ? `Multistream — Total: ${group.total_viewer_count.toLocaleString('pt-BR')} (${
        twitchStream
          ? `Twitch: ${Number(twitchStream.viewer_count || 0).toLocaleString('pt-BR')}`
          : ''
      }${twitchStream && kickStream ? ' · ' : ''}${
        kickStream
          ? `Kick: ${Number(kickStream.viewer_count || 0).toLocaleString('pt-BR')}`
          : ''
      })`
    : `${Number(st.viewer_count || 0).toLocaleString('pt-BR')} espectadores na ${
        st.platform === 'kick' ? 'Kick' : 'Twitch'
      }`;

  return (
    <article className="group flex min-w-0 flex-col">
      <PlatformHoverFrame platform={st.platform}>
        <a
          href={st.stream_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Assistir ${st.streamer_name}`}
          className="relative block aspect-video w-full overflow-hidden bg-[#111114]"
        >
          <ResilientThumbnail
            src={st.thumbnail_url}
            alt={st.title || st.streamer_name}
            fallbackAvatar={st.profile_picture}
            kind="stream"
            offline={!group.is_live}
          />

          {/* Gradiente inferior para garantir contraste sobre qualquer cena */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
          />

          {group.is_live ? (
            <>
              {/* Selo LIVE glassmorphism (ponto vermelho exclusivo para LIVE) */}
              <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                Live
              </span>

              {isMulti && (
                <span
                  title={viewersBreakdownTitle}
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-zinc-100 backdrop-blur-md"
                >
                  Multistream
                </span>
              )}

              {/* Viewers com glassmorphism e tabular-nums */}
              <span
                title={viewersBreakdownTitle}
                className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[11px] text-zinc-100 backdrop-blur-md"
              >
                <span className="font-mono font-medium tabular-nums">
                  {formatCompactNumber(group.total_viewer_count)}
                </span>
                <span className="text-[10px] text-zinc-300">assistindo</span>
                {isMulti && twitchStream && kickStream && (
                  <span className="hidden border-l border-white/15 pl-1.5 font-mono text-[10px] tabular-nums text-zinc-300 sm:inline">
                    <span className="text-purple-300">
                      {formatCompactNumber(twitchStream.viewer_count)}
                    </span>
                    {' + '}
                    <span className="text-emerald-300">
                      {formatCompactNumber(kickStream.viewer_count)}
                    </span>
                  </span>
                )}
              </span>
            </>
          ) : (
            <span className="absolute top-2.5 left-2.5 inline-flex items-center rounded-md border border-white/10 bg-black/55 px-2 py-0.5 text-[10px] font-medium text-zinc-400 backdrop-blur-md">
              Offline
            </span>
          )}
        </a>
      </PlatformHoverFrame>

      <div className="mt-2.5 flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <StreamerAvatar
            src={st.profile_picture}
            name={st.streamer_name}
            platform={st.platform}
            platforms={group.platforms}
            offline={!group.is_live}
            ringClassName="ring-[#09090B]"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <a
                href={st.stream_url}
                target="_blank"
                rel="noopener noreferrer"
                title={st.title || st.streamer_name}
                className="truncate text-[13px] font-medium text-zinc-100 transition-colors hover:text-white"
              >
                {st.streamer_name}
              </a>

              {/* Selos semânticos de plataforma (ambos em multistream, ou individual destacado quando distintos) */}
              <div className="flex shrink-0 items-center gap-1">
                {group.platforms.map((plat) => {
                  const targetUrl = group.byPlatform[plat]?.stream_url || st.stream_url;
                  return (
                    <a
                      key={plat}
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Abrir canal na ${plat === 'kick' ? 'Kick' : 'Twitch'}`}
                    >
                      <PlatformSemanticPill platform={plat} compact />
                    </a>
                  );
                })}
              </div>
            </div>

            <p
              title={st.title || st.category || undefined}
              className="mt-0.5 truncate text-xs text-zinc-400"
            >
              {group.is_live
                ? st.category || st.title || 'Transmissão ao vivo'
                : st.category || 'Sem transmissão ativa'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onSelectChannelClips(
              st.slug,
              isMulti ? 'both' : st.platform,
              group.key
            )
          }
          title={
            isMulti
              ? `Ver clipes de ${st.streamer_name} na Twitch e Kick`
              : `Ver clipes de ${st.streamer_name}`
          }
          className="inline-flex h-7.5 shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#18181B] px-2.5 text-xs font-medium text-zinc-100 transition hover:border-white/[0.18] hover:bg-white/[0.10] hover:text-white cursor-pointer"
        >
          <Scissors className="h-3 w-3 text-purple-300" />
          {explicitClipsCount !== null ? (
            <span>
              <span className="font-mono tabular-nums">{explicitClipsCount}</span>{' '}
              {explicitClipsCount === 1 ? 'clipe' : 'clipes'}
            </span>
          ) : (
            <span>Clipes</span>
          )}
        </button>
      </div>
    </article>
  );
}

export function LivestreamsGrid({
  streams,
  followedChannels = [],
  defaultExpandOffline = false,
  onSelectChannelClips
}: LivestreamsGridProps) {
  // Completa canais offline seguidos que ainda não vieram na lista de livestreams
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

  // Separação estrita: "Ao vivo" exibe exclusivamente transmissões ao vivo
  const liveGroups = useMemo(() => grouped.filter((g) => g.is_live), [grouped]);
  const offlineGroups = useMemo(
    () => grouped.filter((g) => !g.is_live),
    [grouped]
  );

  const [offlineExpanded, setOfflineExpanded] = useState(defaultExpandOffline);

  if (liveGroups.length === 0 && offlineGroups.length === 0) {
    return null;
  }

  const showOfflineCards = offlineExpanded || (defaultExpandOffline && liveGroups.length === 0);

  return (
    <div className="space-y-6">
      {/* Seção 1: Exclusivamente canais AO VIVO */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-white">Ao vivo</h2>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.06] bg-[#111114] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-zinc-300">
              {liveGroups.length > 0 && (
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              )}
              {liveGroups.length}
            </span>
          </div>
        </div>

        {liveGroups.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] bg-[#111114] px-5 py-6 text-center text-xs text-zinc-400">
            Nenhum canal seguido está ao vivo neste momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {liveGroups.map((group) => (
              <StreamCard
                key={group.key}
                group={group}
                onSelectChannelClips={onSelectChannelClips}
              />
            ))}
          </div>
        )}
      </section>

      {/* Seção 2: Canais Offline separados e recolhíveis */}
      {offlineGroups.length > 0 && (
        <section className="space-y-3 border-t border-white/[0.05] pt-4">
          <button
            type="button"
            onClick={() => setOfflineExpanded((prev) => !prev)}
            aria-expanded={showOfflineCards}
            className="group inline-flex items-center gap-2 rounded-lg px-1 py-1 text-left transition cursor-pointer"
          >
            <span className="text-xs font-semibold tracking-tight text-zinc-400 transition group-hover:text-zinc-200">
              Offline
            </span>
            <span className="rounded-md border border-white/[0.06] bg-[#111114] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-500">
              {offlineGroups.length}
            </span>
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 group-hover:text-zinc-300',
                showOfflineCards && 'rotate-180'
              )}
            />
          </button>

          {showOfflineCards && (
            <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {offlineGroups.slice(0, 16).map((group) => (
                <StreamCard
                  key={group.key}
                  group={group}
                  onSelectChannelClips={onSelectChannelClips}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
