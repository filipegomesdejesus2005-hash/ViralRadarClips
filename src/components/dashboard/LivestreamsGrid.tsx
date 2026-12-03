'use client';

import React from 'react';
import { ExternalLink, Film } from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { LivestreamItem, Platform } from '@/types/radar';

interface LivestreamsGridProps {
  streams: LivestreamItem[];
  onSelectChannelClips: (slug: string, platform: Platform) => void;
}

export function LivestreamsGrid({
  streams,
  onSelectChannelClips
}: LivestreamsGridProps) {
  if (streams.length === 0) return null;

  const onlineCount = streams.filter((s) => s.is_live).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold tracking-tight text-white">
            Transmissões ao Vivo
          </h2>
          <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-400">
            {onlineCount} online
          </span>
        </div>
        <span className="text-xs text-zinc-500">
          Canais seguidos priorizados no topo
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {streams.map((st) => {
          const startedTime = st.started_at
            ? new Date(st.started_at).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit'
              })
            : '';

          return (
            <article
              key={st.id}
              className={cn(
                'group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] transition duration-200 hover:-translate-y-0.5 hover:border-purple-500/50 hover:shadow-[0_12px_30px_-10px_rgba(145,70,255,0.2)]',
                !st.is_live && 'opacity-70'
              )}
            >
              {/* Thumbnail 16:9 */}
              <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                {st.thumbnail_url ? (
                  <img
                    src={st.thumbnail_url}
                    alt={st.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-950 text-xs text-zinc-500">
                    {st.is_live ? 'Transmissão ao vivo' : 'Canal offline'}
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />

                {/* Tag plataforma topo esquerdo */}
                <span
                  className={cn(
                    'absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold backdrop-blur-md',
                    st.platform === 'kick'
                      ? 'border border-[#00e676]/40 bg-black/75 text-[#53fc18]'
                      : 'border border-[#9146ff]/50 bg-[#9146ff]/85 text-white'
                  )}
                >
                  {st.platform === 'kick' ? (
                    <SiKick className="h-2.5 w-2.5" />
                  ) : (
                    <SiTwitch className="h-2.5 w-2.5" />
                  )}
                  {st.platform === 'kick' ? 'KICK' : 'TWITCH'}
                </span>

                {/* Badge AO VIVO topo direito */}
                <span
                  className={cn(
                    'absolute top-2.5 right-2.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide backdrop-blur-md',
                    st.is_live
                      ? 'bg-rose-600/90 text-white shadow-sm'
                      : 'border border-white/10 bg-zinc-900/90 text-zinc-400'
                  )}
                >
                  {st.is_live ? 'AO VIVO' : 'OFFLINE'}
                </span>

                {/* Contador de espectadores na base */}
                {st.is_live && (
                  <span className="absolute bottom-2 left-2.5 rounded bg-black/75 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-100 backdrop-blur-sm">
                    {Number(st.viewer_count || 0).toLocaleString('pt-BR')} assistindo
                  </span>
                )}
              </div>

              {/* Corpo do card */}
              <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                <div className="flex items-center gap-2.5">
                  {st.profile_picture ? (
                    <img
                      src={st.profile_picture}
                      alt={st.streamer_name}
                      className={cn(
                        'h-8 w-8 shrink-0 rounded-full object-cover border',
                        st.platform === 'kick'
                          ? 'border-[#00e676]/60'
                          : 'border-[#9146ff]/60'
                      )}
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-zinc-300">
                      {st.streamer_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-sm font-semibold text-white">
                      <span className="truncate">{st.streamer_name}</span>
                      {st.is_followed && (
                        <span className="text-[11px] text-amber-400" title="Canal seguido">
                          ★
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-zinc-400">
                      {st.category || 'Sem categoria'}
                      {startedTime ? ` · ${startedTime}` : ''}
                    </div>
                  </div>
                </div>

                <p
                  title={st.title}
                  className="line-clamp-2 text-xs font-medium leading-relaxed text-zinc-300"
                >
                  {st.title}
                </p>

                <div className="mt-auto grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2.5">
                  <a
                    href={st.stream_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-zinc-900 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/20 hover:bg-zinc-800 transition"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {st.is_live ? 'Ver Live' : 'Ver Perfil'}
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelectChannelClips(st.slug, st.platform)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 py-1.5 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition cursor-pointer"
                  >
                    <Film className="h-3 w-3" />
                    Ver Clipes
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
