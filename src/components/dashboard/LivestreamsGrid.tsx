'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import { PlatformHoverFrame, StreamerAvatar } from './PlatformVisuals';
import type { LivestreamItem, Platform } from '@/types/radar';

interface LivestreamsGridProps {
  streams: LivestreamItem[];
  onSelectChannelClips: (slug: string, platform: Platform) => void;
}

export function LivestreamsGrid({ streams, onSelectChannelClips }: LivestreamsGridProps) {
  if (streams.length === 0) return null;

  const onlineCount = streams.filter((s) => s.is_live).length;

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-white">Ao vivo</h2>
          <span className="font-mono text-xs tabular-nums text-zinc-500">
            {onlineCount}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {streams.map((st) => {
          return (
            <article
              key={st.id}
              className={cn('group flex min-w-0 flex-col', !st.is_live && 'opacity-55')}
            >
              <PlatformHoverFrame platform={st.platform}>
                <a
                  href={st.stream_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Assistir ${st.streamer_name}`}
                  className="relative block aspect-video w-full overflow-hidden bg-[#121216]"
                >
                  {st.thumbnail_url ? (
                    <img
                      src={st.thumbnail_url}
                      alt={st.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500">
                      {st.is_live ? 'Ao vivo' : 'Offline'}
                    </div>
                  )}

                  {st.is_live && (
                    <>
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white backdrop-blur-sm">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                        Live
                      </span>
                      <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-zinc-100 backdrop-blur-sm">
                        {formatCompactNumber(st.viewer_count)}
                      </span>
                    </>
                  )}
                </a>
              </PlatformHoverFrame>

              <div className="mt-2.5 flex items-center gap-2.5">
                <StreamerAvatar
                  src={st.profile_picture}
                  name={st.streamer_name}
                  platform={st.platform}
                  offline={!st.is_live}
                />
                <div className="min-w-0 flex-1">
                  <a
                    href={st.stream_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={st.title}
                    className="block truncate text-[13px] font-medium text-zinc-100 transition-colors hover:text-white"
                  >
                    {st.streamer_name}
                  </a>
                  <p className="truncate text-xs text-zinc-500">
                    {st.category || st.title || 'Transmissão'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectChannelClips(st.slug, st.platform)}
                  className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                >
                  Clipes
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
