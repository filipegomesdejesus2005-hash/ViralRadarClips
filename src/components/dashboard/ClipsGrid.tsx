'use client';

import React from 'react';
import { ChevronDown, Clock, Download, Play, Smartphone } from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  BrandGradientText,
  PLATFORM_ACCENT,
  PlatformHoverFrame,
  StreamerAvatar
} from './PlatformVisuals';
import type { ClipItem, Platform, SortMode } from '@/types/radar';

interface ClipsGridProps {
  clips: ClipItem[];
  sortBy: SortMode;
  isChannelSearch: boolean;
  downloadingIds: Record<string, boolean>;
  onWatch: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onDownload: (clip: ClipItem) => void;
  onOpenEditor: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onSendToTikTok?: (clip: ClipItem) => void;
  onSendToInstagram?: (clip: ClipItem) => void;
  onSendToYouTube?: (clip: ClipItem) => void;
  showLoadMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

function formatClipDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatClipCreatedAt(iso?: string | null): { shortBadge: string; fullLabel: string } {
  if (!iso) return { shortBadge: '', fullLabel: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { shortBadge: '', fullLabel: '' };
  const dayMonth = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const fullDate = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return {
    shortBadge: `${dayMonth} · ${hhmm}`,
    fullLabel: `${fullDate} às ${hhmm}`
  };
}

const SECONDARY_BTN =
  'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md bg-[#2f2f35] text-[12px] font-semibold text-[#efeff1] transition hover:bg-[#3a3a3d] disabled:opacity-50 cursor-pointer';

export function ClipsGrid({
  clips,
  sortBy,
  isChannelSearch,
  downloadingIds,
  onWatch,
  onDownload,
  onOpenEditor,
  onSendToTikTok,
  onSendToInstagram,
  onSendToYouTube,
  showLoadMore,
  loadingMore,
  onLoadMore
}: ClipsGridProps) {
  return (
    <section className="space-y-4">
      {!isChannelSearch && (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold tracking-tight text-[#efeff1]">
              Clipes <BrandGradientText>virais</BrandGradientText>
            </h2>
            <span className="rounded-full bg-[#2f2f35] px-2 py-0.5 text-xs font-bold tabular-nums text-[#adadb8]">
              {clips.length}
            </span>
          </div>
          <span className="text-[13px] text-[#adadb8]">
            Ordenado por{' '}
            <span className="font-semibold text-[#efeff1]">
              {sortBy === 'date'
                ? 'mais recentes'
                : sortBy === 'views'
                  ? 'mais vistos'
                  : 'velocidade (views/h)'}
            </span>
          </span>
        </div>
      )}

      {clips.length === 0 ? (
        <div className="rounded-md border border-dashed border-white/10 bg-[#18181b] px-6 py-12 text-center text-[13px] text-[#adadb8]">
          Nenhum clipe encontrado para os filtros atuais. Busque um streamer na barra acima ou
          adicione canais na barra lateral.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-8 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {clips.map((clip) => {
            const accent = PLATFORM_ACCENT[clip.platform];
            const isDownloading = Boolean(downloadingIds[clip.id]);
            const createdInfo = formatClipCreatedAt(clip.created_at);

            return (
              <article key={`${clip.platform}:${clip.id}`} className="group flex min-w-0 flex-col">
                <PlatformHoverFrame platform={clip.platform}>
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    aria-label={`Assistir clipe: ${clip.title}`}
                    className="relative block aspect-video w-full overflow-hidden rounded-md bg-black text-left cursor-pointer"
                  >
                    <img
                      src={clip.thumbnail_url}
                      alt={clip.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/70 to-transparent" />

                    {/* Duração (topo esquerdo, como nos clipes da Twitch) */}
                    <span className="absolute top-2 left-2 rounded-[4px] bg-black/70 px-1.5 py-[1px] text-[12px] font-semibold tabular-nums text-white">
                      {formatClipDuration(clip.duration)}
                    </span>

                    {/* Velocidade viral em verde neon (Kick) */}
                    <span className="absolute top-2 right-2 rounded-[4px] border border-[#53fc18]/30 bg-black/70 px-1.5 py-[1px] text-[12px] font-bold tabular-nums text-[#53fc18] backdrop-blur-md">
                      ⚡ {formatCompactNumber(clip.views_per_hour)}/h
                    </span>

                    {/* Visualizações e data + hora (base) */}
                    <span className="absolute bottom-2 left-2 rounded-[4px] bg-black/75 px-1.5 py-[1px] text-[12px] font-semibold tabular-nums text-white">
                      {formatCompactNumber(clip.view_count)} visualizações
                    </span>
                    {createdInfo.shortBadge && (
                      <span
                        title={`Criado em ${createdInfo.fullLabel}`}
                        className="absolute right-2 bottom-2 rounded-[4px] bg-black/75 px-1.5 py-[1px] font-mono text-[11px] font-semibold tabular-nums text-white"
                      >
                        {createdInfo.shortBadge}
                      </span>
                    )}

                    {/* Play central no hover */}
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                      <span
                        className={cn(
                          'flex h-11 w-11 items-center justify-center rounded-full shadow-lg',
                          clip.platform === 'kick'
                            ? 'bg-[#53fc18] text-black'
                            : 'bg-[#9146ff] text-white'
                        )}
                      >
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </span>
                    </span>
                  </button>
                </PlatformHoverFrame>

                <div className="mt-2.5 flex gap-2.5">
                  <StreamerAvatar
                    src={clip.broadcaster_avatar}
                    name={clip.broadcaster_name}
                    platform={clip.platform}
                  />
                  <div className="min-w-0 flex-1 leading-snug">
                    <h3
                      title={clip.title}
                      className={cn(
                        'line-clamp-2 text-[14px] font-semibold text-[#efeff1] transition-colors',
                        accent.groupHoverText
                      )}
                    >
                      {clip.title}
                    </h3>
                    <a
                      href={clip.channel_url || clip.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        'block truncate text-[13px] text-[#adadb8] transition-colors',
                        accent.hoverText
                      )}
                    >
                      {clip.broadcaster_name}
                    </a>
                    <p className="truncate text-[12px] text-[#7a7a85]">
                      Clipado por <span className="text-[#adadb8]">{clip.creator_name}</span>
                      {clip.category?.name ? ` · ${clip.category.name}` : ''}
                    </p>
                    {createdInfo.fullLabel && (
                      <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[#adadb8]">
                        <Clock className="h-3 w-3 shrink-0 text-[#bf94ff]" />
                        <span>{createdInfo.fullLabel}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Ações principais */}
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    className={SECONDARY_BTN}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Assistir
                  </button>
                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => onDownload(clip)}
                    className={SECONDARY_BTN}
                  >
                    <Download className="h-3.5 w-3.5 text-[#53fc18]" />
                    {isDownloading ? '...' : 'MP4'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEditor(clip.id, clip.platform, clip.video_url)}
                    title="Abrir no Editor Vertical 9:16"
                    className="inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md bg-[#9146ff] text-[12px] font-bold text-white transition hover:bg-[#772ce8] cursor-pointer"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    9:16
                  </button>
                </div>

                {(onSendToTikTok || onSendToInstagram || onSendToYouTube) && (
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {onSendToTikTok && (
                      <button
                        type="button"
                        onClick={() => onSendToTikTok(clip)}
                        title="Publicar apenas no TikTok"
                        className={SECONDARY_BTN}
                      >
                        <SiTiktok className="h-3 w-3 shrink-0 text-[#25f4ee]" />
                        TikTok
                      </button>
                    )}
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Publicação direta no Instagram Reels — Em breve"
                      className="inline-flex h-[30px] items-center justify-center gap-1 rounded-md border border-white/[0.06] bg-[#1f1f24]/60 px-1.5 text-[10px] font-semibold text-zinc-500 opacity-75 cursor-not-allowed select-none"
                    >
                      <SiInstagram className="h-2.5 w-2.5 shrink-0 text-zinc-500" />
                      <span className="truncate">Em breve</span>
                    </button>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Publicação direta no YouTube Shorts — Em breve"
                      className="inline-flex h-[30px] items-center justify-center gap-1 rounded-md border border-white/[0.06] bg-[#1f1f24]/60 px-1.5 text-[10px] font-semibold text-zinc-500 opacity-75 cursor-not-allowed select-none"
                    >
                      <SiYoutube className="h-2.5 w-2.5 shrink-0 text-zinc-500" />
                      <span className="truncate">Em breve</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* "Mostrar mais" no estilo Twitch, com linhas divisórias */}
      {showLoadMore && (
        <div className="flex items-center gap-3 pt-4">
          <span className="h-px flex-1 bg-white/10" />
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold text-[#bf94ff] transition hover:bg-[#9146ff]/10 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? 'Carregando...' : 'Mostrar mais'}
            {!loadingMore && <ChevronDown className="h-4 w-4" />}
          </button>
          <span className="h-px flex-1 bg-white/10" />
        </div>
      )}
    </section>
  );
}
