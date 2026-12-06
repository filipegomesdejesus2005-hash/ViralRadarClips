'use client';

import React from 'react';
import { Download, Play, Send, Smartphone } from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { ClipItem, Platform, SortMode } from '@/types/radar';

interface ClipsGridProps {
  clips: ClipItem[];
  sortBy: SortMode;
  isChannelSearch: boolean;
  downloadingIds: Record<string, boolean>;
  onWatch: (clipId: string, platform: Platform) => void;
  onDownload: (clip: ClipItem) => void;
  onOpenEditor: (clipId: string, platform: Platform) => void;
  onSendToTikTok?: (clip: ClipItem) => void;
  onSendToInstagram?: (clip: ClipItem) => void;
  onPublishSocial?: (clip: ClipItem) => void;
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
  onPublishSocial,
  showLoadMore,
  loadingMore,
  onLoadMore
}: ClipsGridProps) {
  return (
    <section className="space-y-4">
      {!isChannelSearch && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-white">
              Clipes Virais
            </h2>
            <span className="rounded-full border border-white/[0.08] bg-[#121216] px-2 py-0.5 font-mono text-[11px] tabular-nums text-zinc-400">
              {clips.length}
            </span>
          </div>
          <span className="text-xs text-zinc-500">
            Ordenado por{' '}
            {sortBy === 'date'
              ? 'mais recentes'
              : sortBy === 'views'
                ? 'mais vistos'
                : 'velocidade (views/h)'}
          </span>
        </div>
      )}

      {clips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#121216]/60 px-6 py-12 text-center text-sm text-zinc-500">
          Nenhum clipe encontrado para os filtros atuais. Busque um streamer na barra acima ou adicione canais na barra lateral.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {clips.map((clip) => {
            const isDownloading = Boolean(downloadingIds[clip.id]);
            const dateLabel = clip.created_at
              ? new Date(clip.created_at).toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit'
                })
              : '';

            return (
              <article
                key={`${clip.platform}:${clip.id}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] transition duration-200 hover:-translate-y-0.5 hover:border-purple-500/50 hover:shadow-[0_14px_34px_-12px_rgba(145,70,255,0.28)]"
              >
                {/* Thumbnail 16:9 limpa */}
                <div
                  onClick={() => onWatch(clip.id, clip.platform)}
                  className="relative aspect-video w-full cursor-pointer overflow-hidden bg-black"
                >
                  <img
                    src={clip.thumbnail_url}
                    alt={clip.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 to-transparent" />

                  {/* Plataforma topo esquerdo */}
                  <span
                    className={cn(
                      'absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold backdrop-blur-md',
                      clip.platform === 'kick'
                        ? 'border border-[#00e676]/40 bg-black/75 text-[#53fc18]'
                        : 'border border-[#9146ff]/50 bg-[#9146ff]/85 text-white'
                    )}
                  >
                    {clip.platform === 'kick' ? (
                      <SiKick className="h-2.5 w-2.5" />
                    ) : (
                      <SiTwitch className="h-2.5 w-2.5" />
                    )}
                    {clip.platform === 'kick' ? 'KICK' : 'TWITCH'}
                  </span>

                  {/* Velocidade viral topo direito */}
                  <span className="absolute top-2.5 right-2.5 rounded-full border border-[#00e676]/35 bg-black/75 px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#00e676] backdrop-blur-md shadow-sm">
                    ⚡ {Number(clip.views_per_hour || 0).toLocaleString('pt-BR')} views/h
                  </span>

                  {/* Duração canto inferior direito */}
                  <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
                    {formatClipDuration(clip.duration)}
                  </span>
                </div>

                {/* Corpo do card */}
                <div className="flex flex-1 flex-col gap-3 p-3.5">
                  <div className="flex items-center gap-2.5">
                    {clip.broadcaster_avatar ? (
                      <img
                        src={clip.broadcaster_avatar}
                        alt={clip.broadcaster_name}
                        className={cn(
                          'h-8 w-8 shrink-0 rounded-full object-cover border',
                          clip.platform === 'kick'
                            ? 'border-[#00e676]/60'
                            : 'border-[#9146ff]/60'
                        )}
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-300">
                        {clip.broadcaster_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <a
                        href={clip.channel_url || clip.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block truncate text-xs font-semibold text-zinc-200 hover:text-[#bf94ff] transition"
                      >
                        {clip.broadcaster_name}
                      </a>
                      <div className="truncate font-mono text-[11px] tabular-nums text-zinc-500">
                        {Number(clip.view_count || 0).toLocaleString('pt-BR')} views
                        {dateLabel ? ` · ${dateLabel}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h3
                      title={clip.title}
                      className="line-clamp-2 text-sm font-semibold leading-snug text-white"
                    >
                      {clip.title}
                    </h3>
                    <p className="truncate text-[11px] text-zinc-500">
                      Clipe por <span className="text-zinc-300">{clip.creator_name}</span>
                      {clip.category?.name ? ` · ${clip.category.name}` : ''}
                    </p>
                  </div>

                  {/* Rodapé com 3 ações alinhadas */}
                  <div className="mt-auto grid grid-cols-[1fr_0.9fr_1.1fr] gap-2 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => onWatch(clip.id, clip.platform)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-zinc-900 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/20 hover:bg-zinc-800 transition cursor-pointer"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Assistir
                    </button>

                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => onDownload(clip)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#00e676]/30 bg-[#00e676]/12 py-1.5 text-xs font-semibold text-[#00e676] hover:bg-[#00e676]/22 transition disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      {isDownloading ? '...' : 'MP4'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditor(clip.id, clip.platform)}
                      title="Abrir no Editor Vertical 9:16"
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-[#9146ff] to-[#6d28d9] py-1.5 text-xs font-semibold text-white shadow-[0_2px_12px_rgba(145,70,255,0.35)] hover:brightness-110 transition cursor-pointer"
                    >
                      <Smartphone className="h-3 w-3" />
                      9:16
                    </button>
                  </div>

                  {(onPublishSocial || onSendToTikTok || onSendToInstagram) && (
                    <div className="-mt-1 grid grid-cols-1 gap-1.5">
                      {onPublishSocial && (
                        <button
                          type="button"
                          onClick={() => onPublishSocial(clip)}
                          title="Publicar em TikTok, YouTube Shorts e Instagram Reels"
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-500/35 bg-purple-500/15 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 transition cursor-pointer"
                        >
                          <Send className="h-3 w-3" />
                          Publicar (TikTok / Shorts / Reels)
                        </button>
                      )}
                      {(onSendToTikTok || onSendToInstagram) && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {onSendToTikTok && (
                            <button
                              type="button"
                              onClick={() => onSendToTikTok(clip)}
                              title="Enviar este clipe direto para o TikTok"
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                            >
                              <SiTiktok className="h-3 w-3" />
                              TikTok
                            </button>
                          )}
                          {onSendToInstagram && (
                            <button
                              type="button"
                              onClick={() => onSendToInstagram(clip)}
                              title="Publicar este clipe no Instagram Reels"
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-pink-500/35 bg-pink-500/15 py-1.5 text-xs font-semibold text-pink-200 hover:bg-pink-500/25 transition cursor-pointer"
                            >
                              <SiInstagram className="h-3 w-3" />
                              Reels
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showLoadMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="rounded-xl border border-white/[0.08] bg-[#121216] px-6 py-2.5 text-xs font-semibold text-zinc-200 hover:border-purple-500/50 hover:text-white transition disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? 'Carregando mais clipes...' : 'Carregar mais clipes'}
          </button>
        </div>
      )}
    </section>
  );
}
