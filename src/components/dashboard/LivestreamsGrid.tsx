'use client';

import React from 'react';
import { ExternalLink, Film } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  BrandGradientText,
  PLATFORM_ACCENT,
  PlatformHoverFrame,
  StreamerAvatar
} from './PlatformVisuals';
import type { LivestreamItem, Platform } from '@/types/radar';

interface LivestreamsGridProps {
  streams: LivestreamItem[];
  onSelectChannelClips: (slug: string, platform: Platform) => void;
}

export function LivestreamsGrid({ streams, onSelectChannelClips }: LivestreamsGridProps) {
  if (streams.length === 0) return null;

  const onlineCount = streams.filter((s) => s.is_live).length;
  const maxViewerCount = streams.reduce(
    (max, s) => (s.is_live ? Math.max(max, Number(s.viewer_count || 0)) : max),
    0
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-[#efeff1]">
            Transmissões <BrandGradientText>ao vivo</BrandGradientText>
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eb0400]/15 px-2 py-0.5 text-xs font-bold tabular-nums text-[#ff6b6b]">
            {onlineCount > 0 && (
              <span className="h-2 w-2 rounded-full bg-[#eb0400] animate-pulse" />
            )}
            {onlineCount} online
          </span>
        </div>
        <span className="text-[13px] text-[#adadb8]">
          Canais que você segue aparecem primeiro
        </span>
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {streams.map((st, index) => {
          const accent = PLATFORM_ACCENT[st.platform];
          const isKick = st.platform === 'kick';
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

          return (
            <article
              key={st.id}
              className={cn('group flex min-w-0 flex-col', !st.is_live && 'opacity-60')}
            >
              {/* Thumbnail com deslocamento clássico da Twitch na cor da plataforma */}
              <PlatformHoverFrame platform={st.platform}>
                <a
                  href={st.stream_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Assistir ${st.streamer_name} ${st.is_live ? 'ao vivo' : ''}`}
                  className="relative block aspect-video w-full overflow-hidden rounded-md bg-[#18181b]"
                >
                  {st.thumbnail_url ? (
                    <img
                      src={st.thumbnail_url}
                      alt={st.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1f1f23] to-[#0e0e10] text-xs text-[#adadb8]">
                      {st.is_live ? 'Transmissão ao vivo' : 'Canal offline'}
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/70 to-transparent" />

                  {/* AO VIVO: vermelho na Twitch, verde neon na Kick */}
                  <span
                    className={cn(
                      'absolute top-2 left-2 inline-flex items-center gap-1 rounded-[4px] px-1.5 py-[1px] text-[12px] font-bold uppercase tracking-wide',
                      st.is_live
                        ? isKick
                          ? 'bg-[#53fc18] text-black'
                          : 'bg-[#eb0400] text-white'
                        : 'bg-black/70 text-[#adadb8]'
                    )}
                  >
                    {st.is_live && (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full animate-pulse',
                          isKick ? 'bg-black' : 'bg-white'
                        )}
                      />
                    )}
                    {st.is_live ? 'Ao vivo' : 'Offline'}
                  </span>

                  {isTopAudience && (
                    <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-[4px] border border-amber-400/30 bg-black/65 px-1.5 py-[1px] text-[11px] font-bold text-amber-300 backdrop-blur-md">
                      🔥 Em Alta
                    </span>
                  )}

                  {st.is_live && (
                    <span className="absolute bottom-2 left-2 rounded-[4px] border border-white/10 bg-black/60 px-1.5 py-[1px] text-[12px] font-semibold tabular-nums text-white backdrop-blur-md">
                      {formatCompactNumber(st.viewer_count)} espectadores
                    </span>
                  )}
                </a>
              </PlatformHoverFrame>

              {/* Informações no estilo Twitch/Kick */}
              <div className="mt-2.5 flex gap-2.5">
                <StreamerAvatar
                  src={st.profile_picture}
                  name={st.streamer_name}
                  platform={st.platform}
                  offline={!st.is_live}
                />
                <div className="min-w-0 flex-1 leading-snug">
                  <p
                    title={st.title}
                    className={cn(
                      'truncate text-[14px] font-semibold text-[#efeff1] transition-colors',
                      accent.groupHoverText
                    )}
                  >
                    {st.title}
                  </p>
                  <p className="truncate text-[13px] text-[#adadb8]">{st.streamer_name}</p>
                  <p className="truncate text-[13px] text-[#adadb8]">
                    {st.category || 'Sem categoria'}
                    {startedTime ? ` · desde ${startedTime}` : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <span
                      className={cn(
                        'rounded-full px-2 py-[1px] text-[11px] font-semibold',
                        accent.pill
                      )}
                    >
                      {isKick ? 'Kick' : 'Twitch'}
                    </span>
                    {st.is_followed && (
                      <span className="rounded-full bg-[#2f2f35] px-2 py-[1px] text-[11px] font-semibold text-[#adadb8]">
                        Seguindo
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Ações: secundária cinza (Twitch) + primária na cor da plataforma */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a
                  href={st.stream_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md bg-[#2f2f35] text-[13px] font-semibold text-[#efeff1] transition hover:bg-[#3a3a3d]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {st.is_live ? 'Ver Live' : 'Ver Perfil'}
                </a>
                <button
                  type="button"
                  onClick={() => onSelectChannelClips(st.slug, st.platform)}
                  className={cn(
                    'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md text-[13px] font-bold transition cursor-pointer',
                    accent.primaryBtn
                  )}
                >
                  <Film className="h-3.5 w-3.5" />
                  Ver Clipes
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
