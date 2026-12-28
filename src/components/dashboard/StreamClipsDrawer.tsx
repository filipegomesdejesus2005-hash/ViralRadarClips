'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Play,
  RefreshCw,
  Smartphone,
  Star,
  X,
  Zap
} from 'lucide-react';
import { SiTiktok } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformSemanticPill,
  ResilientThumbnail,
  StreamerAvatar
} from './PlatformVisuals';
import type { ClipItem, Platform, SortMode } from '@/types/radar';

const FAVORITE_CLIPS_STORAGE_KEY = 'vr_favorite_clips_v1';

export interface StreamClipsDrawerTarget {
  key: string;
  streamerName: string;
  avatar: string;
  primaryPlatform: Platform;
  platforms: Platform[];
  twitchSlug?: string;
  kickSlug?: string;
  twitchUrl?: string;
  kickUrl?: string;
  isLive: boolean;
  viewerCount: number;
  category?: string;
}

interface StreamClipsDrawerProps {
  target: StreamClipsDrawerTarget | null;
  days: string;
  onChangeDays: (nextDays: string) => void;
  sortBy: SortMode;
  downloadingIds: Record<string, boolean>;
  onClose: () => void;
  onWatchClip: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onOpenEditor9x16: (clip: ClipItem) => void;
  onDownloadClip: (clip: ClipItem) => void;
  onSendToTikTok?: (clip: ClipItem) => void;
}

function formatClipClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatClipTimestampPtBr(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ddmm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${ddmm} · ${hhmm}`;
}

function sortDrawerClips(clips: ClipItem[], sortBy: SortMode): ClipItem[] {
  const copy = [...clips];
  if (sortBy === 'az') {
    copy.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt-BR'));
  } else if (sortBy === 'date') {
    copy.sort(
      (a, b) =>
        new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  } else if (sortBy === 'views') {
    copy.sort(
      (a, b) =>
        (b.view_count || 0) - (a.view_count || 0) ||
        (b.views_per_hour || 0) - (a.views_per_hour || 0)
    );
  } else {
    copy.sort(
      (a, b) =>
        (b.views_per_hour || 0) - (a.views_per_hour || 0) ||
        (b.view_count || 0) - (a.view_count || 0)
    );
  }
  return copy;
}

export function StreamClipsDrawer({
  target,
  days,
  onChangeDays,
  sortBy,
  downloadingIds,
  onClose,
  onWatchClip,
  onOpenEditor9x16,
  onDownloadClip,
  onSendToTikTok
}: StreamClipsDrawerProps) {
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Record<string, boolean>>({});
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FAVORITE_CLIPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') {
          setFavoriteIds(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Fecha com tecla Esc
  useEffect(() => {
    if (!target) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  const fetchDrawerClips = useCallback(async () => {
    if (!target) return;
    setLoading(true);
    setErrorMsg(null);

    const apiSort = sortBy === 'az' ? 'velocity' : sortBy;

    const queryOne = async (platform: Platform, slug?: string) => {
      if (!slug) return { ok: false, clips: [] as ClipItem[], error: '' };
      const params = new URLSearchParams({
        days,
        sort: apiSort,
        platform
      });
      const res = await fetch(
        `/api/clips/${encodeURIComponent(slug)}?${params.toString()}`
      );
      const data = (await res.json().catch(() => ({}))) as {
        clips?: ClipItem[];
        error?: string;
      };
      return {
        ok: res.ok,
        clips: Array.isArray(data.clips) ? data.clips : [],
        error: data.error || ''
      };
    };

    try {
      const requests: Array<Promise<{ ok: boolean; clips: ClipItem[]; error: string }>> = [];
      if (target.platforms.includes('twitch') && target.twitchSlug) {
        requests.push(queryOne('twitch', target.twitchSlug));
      }
      if (target.platforms.includes('kick') && target.kickSlug) {
        requests.push(queryOne('kick', target.kickSlug));
      }

      const results = await Promise.all(requests);
      const anyOk = results.some((r) => r.ok);
      if (!anyOk && results.length > 0) {
        throw new Error(
          results[0].error || 'Não foi possível carregar os clipes deste canal.'
        );
      }

      const seen = new Set<string>();
      const combined: ClipItem[] = [];
      for (const res of results) {
        for (const c of res.clips) {
          const k = `${c.platform}:${c.id}`;
          if (!seen.has(k)) {
            seen.add(k);
            combined.push(c);
          }
        }
      }

      setClips(combined);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Falha ao buscar clipes do streamer.'
      );
    } finally {
      setLoading(false);
    }
  }, [target, days, sortBy]);

  useEffect(() => {
    setOnlyFavorites(false);
    if (target) {
      void fetchDrawerClips();
    } else {
      setClips([]);
      setErrorMsg(null);
    }
  }, [target, fetchDrawerClips]);

  function toggleFavorite(clip: ClipItem) {
    const key = `${clip.platform}:${clip.id}`;
    setFavoriteIds((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = true;
      }
      try {
        localStorage.setItem(FAVORITE_CLIPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function handleCopyLink(clip: ClipItem) {
    const link = clip.url || clip.video_url || '';
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      const key = `${clip.platform}:${clip.id}`;
      setCopiedId(key);
      setTimeout(() => {
        setCopiedId((cur) => (cur === key ? null : cur));
      }, 2000);
    } catch {
      // ignore clipboard restriction
    }
  }

  const sortedClips = useMemo(() => {
    const ordered = sortDrawerClips(clips, sortBy);
    if (!onlyFavorites) return ordered;
    return ordered.filter((c) => Boolean(favoriteIds[`${c.platform}:${c.id}`]));
  }, [clips, sortBy, onlyFavorites, favoriteIds]);

  const favoritesInListCount = useMemo(
    () =>
      clips.filter((c) => Boolean(favoriteIds[`${c.platform}:${c.id}`])).length,
    [clips, favoriteIds]
  );

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Clipes de ${target.streamerName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-dvh w-full max-w-lg flex-col overflow-hidden border-l border-white/[0.08] bg-[#0B100F]/98 text-zinc-100 shadow-[0_0_60px_rgba(0,0,0,0.85)] backdrop-blur-xl">
        {/* Cabeçalho do Drawer */}
        <div className="shrink-0 border-b border-white/[0.06] bg-[#0E1312]/95 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <StreamerAvatar
                src={target.avatar}
                name={target.streamerName}
                platform={target.primaryPlatform}
                platforms={target.platforms}
                offline={!target.isLive}
                ringClassName="ring-[#0E1312]"
              />

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="truncate text-base font-semibold text-white">
                    {target.streamerName}
                  </h3>
                  {target.platforms.map((p) => (
                    <PlatformSemanticPill key={p} platform={p} compact />
                  ))}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  {target.isLive ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                      <span>LIVE</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {target.viewerCount.toLocaleString('pt-BR')}
                      </span>
                      <span className="text-zinc-500">assistindo</span>
                    </span>
                  ) : (
                    <span className="text-zinc-500">Offline</span>
                  )}

                  {target.category && (
                    <>
                      <span className="text-zinc-600">·</span>
                      <span className="truncate text-zinc-300">{target.category}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Fechar (Esc)"
              aria-label="Fechar painel de clipes"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.06] bg-[#141B19] text-zinc-400 transition hover:border-white/[0.15] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Links externos + Seletor de período sincronizado */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {target.twitchUrl && (
                <a
                  href={target.twitchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-purple-500/25 bg-purple-500/12 px-2.5 text-[11px] font-medium text-purple-200 transition hover:bg-purple-500/20 hover:text-white"
                >
                  <span>Twitch</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {target.kickUrl && (
                <a
                  href={target.kickUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/12 px-2.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20 hover:text-white"
                >
                  <span>Kick</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {favoritesInListCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((v) => !v)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer',
                    onlyFavorites
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-white/[0.06] bg-[#141B19] text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  <span className="font-mono tabular-nums">{favoritesInListCount}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex h-7 items-center rounded-lg border border-white/[0.06] bg-[#090D0C] p-0.5">
                {(
                  [
                    { id: '1', label: '24h' },
                    { id: '7', label: '7d' },
                    { id: '30', label: '30d' }
                  ] as const
                ).map((p) => {
                  const active = days === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChangeDays(p.id)}
                      className={cn(
                        'h-6 rounded-md px-2 text-[11px] font-medium transition cursor-pointer',
                        active
                          ? 'bg-[#7C3AED] text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      )}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void fetchDrawerClips()}
                title="Atualizar clipes deste canal"
                aria-label="Atualizar clipes"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.06] bg-[#141B19] text-zinc-300 transition hover:border-emerald-400/25 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              </button>
            </div>
          </div>
        </div>

        {/* Lista de Clipes do Canal */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]"
              />
            ))
          ) : errorMsg ? (
            <div className="rounded-2xl border border-rose-400/20 bg-rose-500/[0.07] p-6 text-center">
              <AlertTriangle className="mx-auto h-6 w-6 text-rose-300" />
              <p className="mt-2 text-xs font-medium text-rose-100">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchDrawerClips()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6D28D9] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tentar novamente
              </button>
            </div>
          ) : sortedClips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.08] bg-[#0E1312]/80 p-8 text-center">
              <p className="text-xs font-medium text-zinc-300">
                {onlyFavorites
                  ? 'Nenhum clipe favoritado neste período.'
                  : 'Nenhum clipe encontrado para este período.'}
              </p>
              {!onlyFavorites && days !== '30' && (
                <button
                  type="button"
                  onClick={() => onChangeDays('30')}
                  className="mt-3 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3.5 py-1.5 text-xs font-medium text-purple-200 transition hover:bg-purple-500/25 hover:text-white cursor-pointer"
                >
                  Buscar nos últimos 30 dias
                </button>
              )}
            </div>
          ) : (
            sortedClips.map((clip) => {
              const clipKey = `${clip.platform}:${clip.id}`;
              const isFav = Boolean(favoriteIds[clipKey]);
              const isCopied = copiedId === clipKey;
              const isDownloading = Boolean(downloadingIds[clip.id]);
              const createdStr = formatClipTimestampPtBr(clip.created_at);

              return (
                <article
                  key={clipKey}
                  className="group rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-3 transition-colors hover:border-emerald-400/22 hover:bg-[#141B19]/75"
                >
                  <div className="flex gap-3">
                    {/* Thumbnail 16:9 clicável para assistir */}
                    <button
                      type="button"
                      onClick={() =>
                        onWatchClip(clip.id, clip.platform, clip.video_url)
                      }
                      className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#080C0B] text-left cursor-pointer"
                    >
                      <ResilientThumbnail
                        src={clip.thumbnail_url}
                        alt={clip.title}
                        fallbackAvatar={clip.broadcaster_avatar || target.avatar}
                        kind="clip"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent" />
                      {clip.views_per_hour > 0 && (
                        <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300 backdrop-blur-md">
                          <Zap className="h-2.5 w-2.5 fill-current" />
                          {formatCompactNumber(clip.views_per_hour)}/h
                        </span>
                      )}
                      <span className="absolute right-1.5 bottom-1.5 rounded border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white backdrop-blur-md">
                        {formatClipClock(clip.duration)}
                      </span>
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-black/65 text-white backdrop-blur-md">
                          <Play className="ml-0.5 h-3 w-3 fill-current" />
                        </span>
                      </span>
                    </button>

                    {/* Metadados do clipe */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <h4
                            title={clip.title}
                            className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-100"
                          >
                            {clip.title}
                          </h4>
                          <button
                            type="button"
                            onClick={() => toggleFavorite(clip)}
                            title={isFav ? 'Remover dos favoritos' : 'Favoritar clipe'}
                            aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar clipe'}
                            className="shrink-0 rounded-md p-1 text-zinc-500 transition hover:bg-white/10 hover:text-amber-300 cursor-pointer"
                          >
                            <Star
                              className={cn(
                                'h-3.5 w-3.5',
                                isFav && 'fill-amber-400 text-amber-400'
                              )}
                            />
                          </button>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                          <PlatformSemanticPill platform={clip.platform} compact />
                          <span className="font-mono font-medium tabular-nums text-zinc-200">
                            {formatCompactNumber(clip.view_count)} views
                          </span>
                          {createdStr && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="font-mono tabular-nums text-zinc-500">
                                {createdStr}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-1 truncate text-[11px] text-zinc-500">
                        por <span className="text-zinc-400">{clip.creator_name}</span>
                      </div>
                    </div>
                  </div>

                  {/* Barra de ações do clipe no Drawer */}
                  <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.05] pt-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenEditor9x16(clip)}
                      className="inline-flex h-7.5 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.28)] transition hover:bg-[#6D28D9] cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Abrir no Estúdio 9:16
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyLink(clip)}
                      title="Copiar link do clipe"
                      className={cn(
                        'inline-flex h-7.5 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-medium transition cursor-pointer',
                        isCopied
                          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/[0.06] bg-[#141B19] text-zinc-300 hover:border-white/[0.15] hover:text-white'
                      )}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-300" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Link</span>
                        </>
                      )}
                    </button>

                    {onSendToTikTok && (
                      <button
                        type="button"
                        onClick={() => onSendToTikTok(clip)}
                        title="Publicar no TikTok"
                        aria-label="Publicar no TikTok"
                        className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-[#141B19] text-zinc-300 transition hover:border-emerald-400/25 hover:text-white cursor-pointer"
                      >
                        <SiTiktok className="h-3 w-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => onDownloadClip(clip)}
                      title="Baixar MP4"
                      aria-label="Baixar MP4"
                      className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-[#141B19] text-zinc-300 transition hover:border-white/[0.15] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Download
                        className={cn('h-3.5 w-3.5', isDownloading && 'animate-pulse')}
                      />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
