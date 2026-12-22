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
  const maxViewerCount = streams.reduce(
    (max, s) => (s.is_live ? Math.max(max, Number(s.viewer_count || 0)) : max),
    0
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold tracking-tight text-white">
            Transmissões ao Vivo
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-rose-300">
            {onlineCount > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
            )}
            {onlineCount} online
          </span>
        </div>
        <span className="text-xs text-zinc-500">
          Canais seguidos priorizados no topo
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {streams.map((st, index) => {
          const startedTime = st.started_at
            ? new Date(st.started_at).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit'
              })
            : '';

          const isTopAudience =
            index === 0 &&
            Boolean(st.is_live) &&
            maxViewerCount > 0 &&
            Number(st.viewer_count || 0) >= maxViewerCount;

          const isKick = st.platform === 'kick';

          return (
            <article
              key={st.id}
              className={cn(
                'group flex flex-col overflow-hidden rounded-2xl border bg-[#111319]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-200 hover:-translate-y-1',
                isTopAudience
                  ? 'border-amber-400/30 ring-1 ring-amber-400/15'
                  : 'border-white/[0.08]',
                isKick
                  ? 'hover:border-emerald-400/55 hover:shadow-[0_14px_34px_-10px_rgba(34,197,94,0.28)]'
                  : 'hover:border-violet-500/55 hover:shadow-[0_14px_34px_-10px_rgba(139,92,246,0.34)]',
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
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-950 text-xs text-zinc-500">
                    {st.is_live ? 'Transmissão ao vivo' : 'Canal offline'}
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

                {/* Tag plataforma topo esquerdo */}
                <span
                  className={cn(
                    'absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold backdrop-blur-md',
                    isKick
                      ? 'border border-emerald-400/35 bg-black/65 text-[#53fc18]'
                      : 'border border-violet-400/40 bg-violet-600/80 text-white'
                  )}
                >
                  {isKick ? (
                    <SiKick className="h-2.5 w-2.5" />
                  ) : (
                    <SiTwitch className="h-2.5 w-2.5" />
                  )}
                  {isKick ? 'KICK' : 'TWITCH'}
                </span>

                {/* Badge AO VIVO com pulso em tempo real no topo direito */}
                <span
                  className={cn(
                    'absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide backdrop-blur-md',
                    st.is_live
                      ? 'border border-rose-400/30 bg-rose-600/90 text-white shadow-[0_0_14px_rgba(225,29,72,0.4)]'
                      : 'border border-white/10 bg-zinc-900/85 text-zinc-400'
                  )}
                >
                  {st.is_live && (
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                  )}
                  {st.is_live ? 'AO VIVO' : 'OFFLINE'}
                </span>

                {/* Contador de espectadores glassmorphism na base esquerda */}
                {st.is_live && (
                  <span className="absolute bottom-2 left-2.5 rounded-md border border-white/10 bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-100 backdrop-blur-md">
                    {Number(st.viewer_count || 0).toLocaleString('pt-BR')} assistindo
                  </span>
                )}

                {/* Tag discreta 🔥 Em Alta para a live #1 de maior audiência */}
                {isTopAudience && (
                  <span className="absolute right-2.5 bottom-2 inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-md">
                    🔥 Em Alta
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
                        'h-8 w-8 shrink-0 rounded-full border object-cover',
                        isKick
                          ? 'border-emerald-400/60'
                          : 'border-violet-500/60'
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

                {/* Hierarquia clara: "Ver Live" discreto (ghost) e "Ver Clipes" como ação primária vibrante */}
                <div className="mt-auto grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3">
                  <a
                    href={st.stream_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-transparent py-1.5 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/5 hover:text-white"
                  >
                    <ExternalLink className="h-3 w-3 text-zinc-400" />
                    {st.is_live ? 'Ver Live' : 'Ver Perfil'}
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelectChannelClips(st.slug, st.platform)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 py-1.5 text-xs font-medium text-white shadow-[0_4px_14px_rgba(124,58,237,0.32)] transition hover:brightness-110 cursor-pointer"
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
