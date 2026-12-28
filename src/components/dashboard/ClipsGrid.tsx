'use client';

import React from 'react';
import { ChevronDown, Download, Play, Smartphone } from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformHoverFrame,
  PlatformSemanticPill,
  ResilientThumbnail,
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

function formatClipCreatedAt(iso?: string | null): { shortLabel: string; fullLabel: string } {
  if (!iso) return { shortLabel: '', fullLabel: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { shortLabel: '', fullLabel: '' };
  const dayMonth = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const fullDate = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return {
    shortLabel: `${dayMonth} ${hhmm}`,
    fullLabel: `${fullDate} às ${hhmm}`
  };
}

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
    <section className="space-y-3.5">
      {!isChannelSearch && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-white">Clipes</h2>
            <span className="rounded-md border border-white/[0.06] bg-[#111114] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-zinc-300">
              {clips.length}
            </span>
          </div>
          <span className="text-xs text-zinc-500">
            {sortBy === 'date'
              ? 'Ordenado por recentes'
              : sortBy === 'views'
                ? 'Ordenado por visualizações'
                : sortBy === 'az'
                  ? 'Ordenado de A–Z'
                  : 'Ordenado por velocidade'}
          </span>
        </div>
      )}

      {clips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0E1312]/90 px-6 py-12 text-center text-xs text-zinc-400">
          Nenhum clipe encontrado para os filtros atuais.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {clips.map((clip) => {
            const isDownloading = Boolean(downloadingIds[clip.id]);
            const createdInfo = formatClipCreatedAt(clip.created_at);

            return (
              <article key={`${clip.platform}:${clip.id}`} className="group flex min-w-0 flex-col">
                <PlatformHoverFrame platform={clip.platform}>
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    aria-label={`Assistir clipe: ${clip.title}`}
                    className="relative block aspect-video w-full overflow-hidden bg-[#111114] text-left cursor-pointer"
                  >
                    <ResilientThumbnail
                      src={clip.thumbnail_url}
                      alt={clip.title}
                      fallbackAvatar={clip.broadcaster_avatar}
                      kind="clip"
                    />

                    {/* Gradiente sutil de contraste no rodapé da thumbnail */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                    />

                    {/* Badges com efeito vidro (glassmorphism) e tabular-nums */}
                    {clip.views_per_hour > 0 && (
                      <span className="absolute top-2.5 right-2.5 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-emerald-300 backdrop-blur-md">
                        {formatCompactNumber(clip.views_per_hour)}/h
                      </span>
                    )}

                    <span className="absolute bottom-2.5 left-2.5 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 text-[11px] text-zinc-100 backdrop-blur-md">
                      <span className="font-mono font-medium tabular-nums">
                        {formatCompactNumber(clip.view_count)}
                      </span>{' '}
                      <span className="text-[10px] text-zinc-300">views</span>
                    </span>

                    <span className="absolute right-2.5 bottom-2.5 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-zinc-100 backdrop-blur-md">
                      {formatClipDuration(clip.duration)}
                    </span>

                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-md backdrop-blur-md">
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </span>
                  </button>
                </PlatformHoverFrame>

                {/* Metadados limpos com pill semântico da plataforma */}
                <div className="mt-2.5 flex items-start gap-2.5">
                  <StreamerAvatar
                    src={clip.broadcaster_avatar}
                    name={clip.broadcaster_name}
                    platform={clip.platform}
                    ringClassName="ring-[#09090B]"
                  />
                  <div className="min-w-0 flex-1">
                    <h3
                      title={clip.title}
                      className="truncate text-[13px] font-medium text-zinc-100 transition-colors group-hover:text-white"
                    >
                      {clip.title}
                    </h3>
                    <div
                      title={
                        createdInfo.fullLabel
                          ? `${clip.broadcaster_name} • Clipado por ${clip.creator_name} • ${createdInfo.fullLabel}`
                          : `${clip.broadcaster_name} • Clipado por ${clip.creator_name}`
                      }
                      className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-400"
                    >
                      <a
                        href={clip.channel_url || clip.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate font-medium text-zinc-300 transition-colors hover:text-white"
                      >
                        {clip.broadcaster_name}
                      </a>
                      <PlatformSemanticPill platform={clip.platform} compact />
                      {createdInfo.shortLabel && (
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                          {createdInfo.shortLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ações em 1 linha Obsidian-Emerald + Electric Violet */}
                <div className="mt-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenEditor(clip.id, clip.platform, clip.video_url)}
                    title="Abrir no Estúdio Vertical 9:16"
                    className="inline-flex h-7.5 flex-1 items-center justify-center gap-1.5 rounded-lg border border-purple-400/25 bg-[#7C3AED]/20 px-2.5 text-xs font-medium text-purple-100 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-purple-300" />
                    9:16
                  </button>

                  {onSendToTikTok && (
                    <button
                      type="button"
                      onClick={() => onSendToTikTok(clip)}
                      title="Publicar no TikTok"
                      className="inline-flex h-7.5 items-center justify-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#0E1312] px-2.5 text-xs font-medium text-zinc-200 transition hover:border-emerald-400/25 hover:bg-[#141B19] hover:text-white cursor-pointer"
                    >
                      <SiTiktok className="h-3 w-3 shrink-0 text-zinc-300" />
                      TikTok
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => onDownload(clip)}
                    title="Baixar MP4"
                    aria-label="Baixar MP4"
                    className="inline-flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-[#0E1312] text-zinc-400 transition hover:border-emerald-400/25 hover:bg-[#141B19] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Download className={cn('h-3.5 w-3.5', isDownloading && 'animate-pulse')} />
                  </button>

                  {(onSendToInstagram || onSendToYouTube || onSendToTikTok) && (
                    <div
                      title="Instagram Reels e YouTube Shorts — Em breve"
                      className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg border border-white/[0.05] bg-[#0E1312]/70 px-1.5 text-[10px] text-zinc-500 select-none"
                    >
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        title="Instagram Reels — Em breve"
                        className="inline-flex items-center cursor-not-allowed"
                      >
                        <SiInstagram className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        title="YouTube Shorts — Em breve"
                        className="inline-flex items-center gap-1 cursor-not-allowed"
                      >
                        <SiYoutube className="h-2.5 w-2.5" />
                        <span>Em breve</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showLoadMore && (
        <div className="flex justify-center pt-3">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.06] bg-[#111114] px-3.5 text-xs font-medium text-zinc-300 transition hover:border-white/[0.12] hover:bg-[#18181B] hover:text-white disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? 'Carregando...' : 'Mostrar mais'}
            {!loadingMore && <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </section>
  );
}
