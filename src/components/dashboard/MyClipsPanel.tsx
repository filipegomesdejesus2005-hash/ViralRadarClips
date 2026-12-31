'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Flame,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Send,
  Smartphone,
  X
} from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import { DarkSelect, SegmentedPills } from '@/components/ui/DarkSelect';
import type { PublishJobRecord } from '@/lib/integrations/types';
import {
  BrandGradientText,
  PLATFORM_ACCENT,
  PlatformHoverFrame,
  PlatformSemanticPill,
  ResilientThumbnail,
  StreamerAvatar
} from './PlatformVisuals';
import type { ClipItem, Platform, PlatformFilter } from '@/types/radar';

const FAST_SESSION_CACHE_KEY = 'vr_my_clips_fast_v1';

interface MyClipsIdentity {
  connected: boolean;
  id?: string;
  user_id?: string | null;
  login?: string;
  username?: string;
  display_name: string;
  avatar: string;
}

interface MyClipsApiResponse {
  clips: ClipItem[];
  identities?: {
    twitch: MyClipsIdentity | null;
    kick: MyClipsIdentity | null;
  };
  scannedChannels?: {
    twitch: number;
    kick: number;
  };
  totalChannels?: {
    twitch: number;
    kick: number;
  };
  scanProgress?: {
    complete: boolean;
    nextTwitchOffset: number | null;
    nextKickOffset: number | null;
  };
  error?: string;
}

interface MyClipsPanelProps {
  downloadingIds: Record<string, boolean>;
  onWatch: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onDownload: (clip: ClipItem) => void;
  onOpenEditor: (clip: ClipItem) => void;
  onSendToTikTok?: (clip: ClipItem) => void;
  onSendToInstagram?: (clip: ClipItem) => void;
  onSendToYouTube?: (clip: ClipItem) => void;
}

function formatClipBadgeClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** Formata a duração explicitamente em minutos e segundos: ex. "1 min 00 s" ou "0 min 45 s" */
export function formatDurationInMinutesLabel(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins} min ${String(secs).padStart(2, '0')} s`;
}

/** Formata o minuto da live (vod_offset em segundos): ex. "84 min de live (1h 24m)" */
function formatVodOffsetMinutesLabel(offsetSeconds: number): string {
  const totalSec = Math.max(0, Math.round(offsetSeconds));
  const totalMins = Math.floor(totalSec / 60);
  if (totalMins < 60) {
    const remSec = totalSec % 60;
    return `aos ${totalMins} min ${String(remSec).padStart(2, '0')}s da live`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `aos ${totalMins} min da live (${hours}h ${String(mins).padStart(2, '0')}m)`;
}

/** Formata o dia e horário completo em pt-BR: ex. "24/12/2026 às 21:42" */
function formatClipCreatedDay(iso?: string | null): string {
  if (!iso) return 'Data indisponível';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Data indisponível';
  const dayStr = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const timeStr = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit'
  });
  return `${dayStr} às ${timeStr}`;
}

function mergeAndSortMyClips(
  existing: ClipItem[],
  incoming: ClipItem[],
  sortOrder: 'date' | 'views' | 'velocity'
): ClipItem[] {
  const map = new Map<string, ClipItem>();
  for (const c of existing) {
    if (c?.id) map.set(`${c.platform}:${c.id}`, c);
  }
  for (const c of incoming) {
    if (!c?.id) continue;
    const key = `${c.platform}:${c.id}`;
    const prev = map.get(key);
    map.set(key, {
      ...prev,
      ...c,
      broadcaster_avatar: c.broadcaster_avatar || prev?.broadcaster_avatar || ''
    });
  }

  const out = Array.from(map.values());
  if (sortOrder === 'views') {
    out.sort((a, b) => (Number(b.view_count) || 0) - (Number(a.view_count) || 0));
  } else if (sortOrder === 'velocity') {
    out.sort((a, b) => {
      const diff = (Number(b.views_per_hour) || 0) - (Number(a.views_per_hour) || 0);
      if (diff !== 0) return diff;
      return (Number(b.view_count) || 0) - (Number(a.view_count) || 0);
    });
  } else {
    out.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  }
  return out;
}

export function MyClipsPanel({
  downloadingIds,
  onWatch,
  onDownload,
  onOpenEditor,
  onSendToTikTok,
  onSendToInstagram,
  onSendToYouTube
}: MyClipsPanelProps) {
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [identities, setIdentities] = useState<{
    twitch: MyClipsIdentity | null;
    kick: MyClipsIdentity | null;
  }>({ twitch: null, kick: null });
  const [scannedChannels, setScannedChannels] = useState<{ twitch: number; kick: number }>({
    twitch: 0,
    kick: 0
  });
  const [totalChannels, setTotalChannels] = useState<{ twitch: number; kick: number }>({
    twitch: 0,
    kick: 0
  });

  const [loading, setLoading] = useState(true);
  const [backgroundScanning, setBackgroundScanning] = useState(false);
  const [scanPaused, setScanPaused] = useState(false);
  const [resumeOffsets, setResumeOffsets] = useState<{
    tw: number | null;
    kk: number | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [daysFilter, setDaysFilter] = useState<'all' | '7' | '30' | '90'>('all');
  const [sortOrder, setSortOrder] = useState<'date' | 'views' | 'velocity'>('date');
  const [channelInput, setChannelInput] = useState('');
  const [activeChannelQuery, setActiveChannelQuery] = useState('');
  const [manualTwitchNick, setManualTwitchNick] = useState('');
  const [manualKickNick, setManualKickNick] = useState('');

  // Seção integrada: Cortes Criados nas Lives vs. Histórico de Envios 9:16 (TikTok)
  const [activeViewSection, setActiveViewSection] = useState<'authored' | 'published'>('authored');
  const [publishJobs, setPublishJobs] = useState<PublishJobRecord[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobStatusFilter, setJobStatusFilter] = useState<'all' | 'published' | 'processing' | 'failed'>('all');

  const fetchPublishJobsHistory = useCallback(async () => {
    setJobsLoading(true);
    try {
      const res = await fetch('/api/integrations/publish', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { jobs?: PublishJobRecord[] };
      if (Array.isArray(data.jobs)) {
        setPublishJobs(data.jobs);
      }
    } catch {
      // ignore offline/unauthenticated fallback
    } finally {
      setJobsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPublishJobsHistory();
  }, [fetchPublishJobsHistory]);

  const activeScanAbortRef = useRef<AbortController | null>(null);

  // Restaura snapshot rápido da sessão para reabertura em 0ms enquanto atualiza em segundo plano
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(FAST_SESSION_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        ts: number;
        clips: ClipItem[];
        identities: { twitch: MyClipsIdentity | null; kick: MyClipsIdentity | null };
      };
      if (
        parsed &&
        Date.now() - Number(parsed.ts || 0) < 10 * 60 * 1000 &&
        Array.isArray(parsed.clips) &&
        parsed.clips.length > 0
      ) {
        setClips(parsed.clips);
        if (parsed.identities) setIdentities(parsed.identities);
        setLoading(false);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const buildAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (typeof window !== 'undefined') {
      const storedToken = localStorage.getItem('twitch_user_token');
      if (storedToken && storedToken !== 'cookie') {
        headers.Authorization = `Bearer ${storedToken}`;
      }
    }
    return headers;
  }, []);

  const runProgressiveScan = useCallback(
    async (opts?: {
      forceRefresh?: boolean;
      channelOverride?: string;
      twitchUserOverride?: string;
      kickUserOverride?: string;
      startTwOffset?: number | null;
      startKkOffset?: number | null;
      isResume?: boolean;
    }) => {
      activeScanAbortRef.current?.abort();
      const controller = new AbortController();
      activeScanAbortRef.current = controller;

      const ch =
        opts?.channelOverride !== undefined ? opts.channelOverride : activeChannelQuery;
      const twNick =
        opts?.twitchUserOverride !== undefined ? opts.twitchUserOverride : manualTwitchNick;
      const kkNick =
        opts?.kickUserOverride !== undefined ? opts.kickUserOverride : manualKickNick;

      setError(null);
      setScanPaused(false);
      setResumeOffsets(null);

      if (!opts?.isResume) {
        // Mantém clipes já na tela durante refresh manual para zero piscada
        setLoading((prev) => (clips.length > 0 && !ch.trim() ? false : prev || clips.length === 0));
        if (ch.trim() || opts?.forceRefresh) {
          if (ch.trim()) setClips([]);
        }
      }

      const fetchBatch = async (
        twOffset: number | null,
        kkOffset: number | null,
        isFirstBatch: boolean
      ) => {
        const effectivePlatform =
          twOffset === null && kkOffset !== null
            ? 'kick'
            : kkOffset === null && twOffset !== null
              ? 'twitch'
              : 'all';

        const params = new URLSearchParams({
          days: daysFilter,
          sort: sortOrder,
          platform: effectivePlatform
        });
        if (ch.trim()) params.set('channel', ch.trim());
        if (twNick.trim()) params.set('twitch_user', twNick.trim());
        if (kkNick.trim()) params.set('kick_user', kkNick.trim());
        if (isFirstBatch && opts?.forceRefresh) params.set('refresh', '1');
        if (twOffset !== null && twOffset > 0) params.set('tw_offset', String(twOffset));
        if (kkOffset !== null && kkOffset > 0) params.set('kk_offset', String(kkOffset));

        const res = await fetch(`/api/my-clips?${params.toString()}`, {
          cache: 'no-store',
          headers: buildAuthHeaders(),
          signal: controller.signal
        });
        const data = (await res.json().catch(() => ({}))) as MyClipsApiResponse;
        if (!res.ok) {
          throw new Error(data.error || 'Não foi possível carregar seus clipes.');
        }
        return data;
      };

      try {
        let nextTw: number | null =
          opts?.startTwOffset !== undefined ? opts.startTwOffset : 0;
        let nextKk: number | null =
          opts?.startKkOffset !== undefined ? opts.startKkOffset : 0;
        let batchIdx = 0;
        const maxBatchesSafety = 45;

        setBackgroundScanning(true);

        while (
          !controller.signal.aborted &&
          batchIdx < maxBatchesSafety &&
          (batchIdx === 0 || nextTw !== null || nextKk !== null)
        ) {
          const isFirst = batchIdx === 0 && !opts?.isResume;
          const data = await fetchBatch(nextTw, nextKk, isFirst);
          if (controller.signal.aborted) return;

          const incomingClips = Array.isArray(data.clips) ? data.clips : [];

          setClips((prev) => {
            const base = isFirst && ch.trim() ? [] : prev;
            const merged = mergeAndSortMyClips(base, incomingClips, sortOrder);
            if (!ch.trim() && daysFilter === 'all' && merged.length > 0) {
              try {
                sessionStorage.setItem(
                  FAST_SESSION_CACHE_KEY,
                  JSON.stringify({
                    ts: Date.now(),
                    clips: merged.slice(0, 160),
                    identities: data.identities || null
                  })
                );
              } catch {
                // ignore quota errors
              }
            }
            return merged;
          });

          if (data.identities) {
            setIdentities((prev) => ({
              twitch: data.identities?.twitch ?? prev.twitch,
              kick: data.identities?.kick ?? prev.kick
            }));
          }

          setScannedChannels((prev) => ({
            twitch:
              nextTw !== null
                ? Math.max(prev.twitch, data.scannedChannels?.twitch ?? 0)
                : prev.twitch,
            kick:
              nextKk !== null
                ? Math.max(prev.kick, data.scannedChannels?.kick ?? 0)
                : prev.kick
          }));

          if (data.totalChannels) {
            setTotalChannels((prev) => ({
              twitch: Math.max(prev.twitch, data.totalChannels?.twitch ?? 0),
              kick: Math.max(prev.kick, data.totalChannels?.kick ?? 0)
            }));
          }

          // Libera a tela imediatamente após o Lote 0 (< 2.5s ou < 300ms via cache)!
          setLoading(false);

          const progress = data.scanProgress;
          if (!progress || progress.complete) {
            nextTw = null;
            nextKk = null;
            break;
          }

          nextTw = progress.nextTwitchOffset;
          nextKk = progress.nextKickOffset;
          batchIdx += 1;

          if (nextTw === null && nextKk === null) {
            break;
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Erro ao buscar seus clipes.');
        setLoading(false);
      } finally {
        if (activeScanAbortRef.current === controller) {
          setBackgroundScanning(false);
          setLoading(false);
        }
      }
    },
    [
      activeChannelQuery,
      manualTwitchNick,
      manualKickNick,
      daysFilter,
      sortOrder,
      buildAuthHeaders,
      clips.length
    ]
  );

  useEffect(() => {
    setScannedChannels({ twitch: 0, kick: 0 });
    setTotalChannels({ twitch: 0, kick: 0 });
    void runProgressiveScan();
    return () => {
      activeScanAbortRef.current?.abort();
    };
  }, [daysFilter, sortOrder, activeChannelQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  function handlePauseBackgroundScan() {
    activeScanAbortRef.current?.abort();
    setBackgroundScanning(false);
    setScanPaused(true);
    setResumeOffsets({
      tw:
        totalChannels.twitch > 0 && scannedChannels.twitch < totalChannels.twitch
          ? scannedChannels.twitch
          : null,
      kk:
        totalChannels.kick > 0 && scannedChannels.kick < totalChannels.kick
          ? scannedChannels.kick
          : null
    });
  }

  function handleResumeBackgroundScan() {
    if (!resumeOffsets) {
      void runProgressiveScan({ forceRefresh: true });
      return;
    }
    void runProgressiveScan({
      startTwOffset: resumeOffsets.tw,
      startKkOffset: resumeOffsets.kk,
      isResume: true
    });
  }

  const visibleClips = useMemo(() => {
    const filtered =
      platformFilter === 'all' || platformFilter === 'multistream'
        ? clips
        : clips.filter((c) => c.platform === platformFilter);
    return mergeAndSortMyClips([], filtered, sortOrder);
  }, [clips, platformFilter, sortOrder]);

  const stats = useMemo(() => {
    const twitchCount = visibleClips.filter((c) => c.platform === 'twitch').length;
    const kickCount = visibleClips.filter((c) => c.platform === 'kick').length;
    const channelsSet = new Set(
      visibleClips.map(
        (c) => `${c.platform}:${(c.broadcaster_slug || c.broadcaster_name || '').toLowerCase()}`
      )
    );
    const totalSeconds = visibleClips.reduce((acc, c) => acc + (Number(c.duration) || 0), 0);
    return {
      twitchCount,
      kickCount,
      uniqueChannels: channelsSet.size,
      totalMinutesLabel: formatDurationInMinutesLabel(totalSeconds)
    };
  }, [visibleClips]);

  const hasAnyIdentity = Boolean(identities.twitch || identities.kick);
  const scannedSum = scannedChannels.twitch + scannedChannels.kick;
  const totalSum = Math.max(scannedSum, totalChannels.twitch + totalChannels.kick);
  const scanProgressPct =
    totalSum > 0 ? Math.min(100, Math.max(6, Math.round((scannedSum / totalSum) * 100))) : 0;

  function handleChannelSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setActiveChannelQuery(channelInput.trim());
  }

  function handleManualIdentitySubmit(e: React.FormEvent) {
    e.preventDefault();
    setScannedChannels({ twitch: 0, kick: 0 });
    void runProgressiveScan({
      forceRefresh: true,
      twitchUserOverride: manualTwitchNick,
      kickUserOverride: manualKickNick
    });
  }

  return (
    <section className="space-y-5 font-sans">
      {/* Cabeçalho Meus Clipes */}
      <div className="bento-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/25 to-emerald-500/20 text-emerald-300">
                <Scissors className="h-4 w-4" />
              </span>
              <h1 className="font-sans text-lg font-semibold tracking-tight text-[#F4F7F6]">
                Meus <BrandGradientText>Clipes Criados</BrandGradientText>
              </h1>
            </div>
            <p className="font-sans text-xs text-[#94A39F]">
              Somente os clipes feitos por você na Twitch e na Kick — indexados no banco para abertura instantânea e varredura progressiva em segundo plano.
            </p>
          </div>

          {/* Identidades conectadas + botão Atualizar */}
          <div className="flex flex-wrap items-center gap-2">
            {identities.twitch ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/25 bg-purple-500/15 px-2.5 py-1 font-sans text-xs font-medium text-purple-300">
                <SiTwitch className="h-3.5 w-3.5 text-purple-300" />
                {identities.twitch.display_name}
              </span>
            ) : (
              <a
                href="/auth/twitch"
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/20 px-2.5 py-1 font-sans text-xs font-medium text-purple-200 transition hover:bg-purple-500/30 hover:text-white"
              >
                <SiTwitch className="h-3.5 w-3.5" />
                Conectar Twitch
              </a>
            )}

            {identities.kick ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/15 px-2.5 py-1 font-sans text-xs font-medium text-emerald-300">
                <SiKick className="h-3.5 w-3.5" />
                {identities.kick.display_name}
              </span>
            ) : (
              <a
                href="/auth/kick"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-1 font-sans text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/30 hover:text-white"
              >
                <SiKick className="h-3.5 w-3.5" />
                Conectar Kick
              </a>
            )}

            <button
              type="button"
              disabled={(loading && !backgroundScanning) || jobsLoading}
              onClick={() => {
                void fetchPublishJobsHistory();
                setScannedChannels({ twitch: 0, kick: 0 });
                void runProgressiveScan({ forceRefresh: true });
              }}
              className="inline-flex h-7.5 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0F1715] px-2.5 font-sans text-xs font-medium text-[#F4F7F6] transition hover:border-emerald-400/30 hover:bg-[#141E1B] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5 text-emerald-300',
                  (loading || backgroundScanning || jobsLoading) && 'animate-spin'
                )}
              />
              {backgroundScanning ? 'Sincronizando...' : 'Atualizar'}
            </button>
          </div>
        </div>

        {/* Alternador entre Clipes Criados nas Lives e Histórico de Cortes 9:16 Publicados */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.06] pt-3.5">
          <SegmentedPills
            value={activeViewSection}
            onChange={(next) => setActiveViewSection(next)}
            ariaLabel="Alternar entre clipes criados nas lives e cortes publicados no TikTok"
            options={[
              {
                value: 'authored',
                label: `Criados nas Lives (${clips.length})`,
                icon: <Scissors className="h-3.5 w-3.5 text-emerald-300" />
              },
              {
                value: 'published',
                label: `Enviados ao TikTok (${publishJobs.length})`,
                icon: <Send className="h-3.5 w-3.5 text-violet-300" />
              }
            ]}
          />

          {publishJobs.length > 0 && (
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/20 hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-300" />
              Ver métricas no Analytics TikTok →
            </Link>
          )}
        </div>

        {/* Barra de progresso não-bloqueante em 2º plano */}
        {activeViewSection === 'authored' && (backgroundScanning || scanPaused) && totalSum > 0 && (
          <div className="mt-3.5 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-200">
                {backgroundScanning ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
                ) : (
                  <Pause className="h-3.5 w-3.5 shrink-0 text-[#94A39F]" />
                )}
                <span>
                  {backgroundScanning
                    ? 'Vasculhando canais restantes em 2º plano'
                    : 'Varredura complementar pausada'}
                  {' — '}
                  <span className="font-mono font-semibold tabular-nums text-white">
                    {scannedSum}
                  </span>{' '}
                  de{' '}
                  <span className="font-mono tabular-nums text-emerald-300">
                    {totalSum}
                  </span>{' '}
                  canais verificados
                </span>
              </div>

              {backgroundScanning ? (
                <button
                  type="button"
                  onClick={handlePauseBackgroundScan}
                  className="rounded-lg border border-white/10 bg-[#0C1211] px-2 py-0.5 text-[11px] font-medium text-[#94A39F] transition hover:text-white cursor-pointer"
                >
                  Pausar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResumeBackgroundScan}
                  className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white cursor-pointer"
                >
                  Continuar
                </button>
              )}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                style={{ width: `${scanProgressPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-all duration-300"
              />
            </div>
          </div>
        )}

        {/* Resumo rápido: Quantidade, Canais Clipados e Minutos Totais */}
        {activeViewSection === 'authored' ? (
        <>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="bento-tile px-3.5 py-2.5">
            <span className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[#94A39F]">
              Clipes feitos por você
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#F4F7F6]">
                {visibleClips.length}
              </span>
              <span className="text-[11px] text-[#94A39F]">
                <span className="text-purple-300">
                  Twitch:{' '}
                  <span className="font-mono tabular-nums">{stats.twitchCount}</span>
                </span>
                {' · '}
                <span className="text-emerald-300">
                  Kick:{' '}
                  <span className="font-mono tabular-nums">{stats.kickCount}</span>
                </span>
              </span>
            </div>
          </div>

          <div className="bento-tile px-3.5 py-2.5">
            <span className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[#94A39F]">
              Canais que você clipou
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#F4F7F6]">
                {stats.uniqueChannels}
              </span>
              <span className="text-[11px] text-[#94A39F]">
                <span className="font-mono tabular-nums text-[#F4F7F6]">
                  {scannedSum}
                </span>
                {totalSum > scannedSum ? (
                  <>
                    /<span className="font-mono tabular-nums">{totalSum}</span>
                  </>
                ) : null}{' '}
                canais verificados
              </span>
            </div>
          </div>

          <div className="bento-tile px-3.5 py-2.5">
            <span className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[#94A39F]">
              Tempo total clipado
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-emerald-300">
                {stats.totalMinutesLabel}
              </span>
              <span className="text-[11px] text-[#94A39F]">soma de minutos</span>
            </div>
          </div>
        </div>

        {/* Filtros de plataforma, período, ordenação e busca em canal específico */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
          <div className="inline-flex rounded-xl border border-white/[0.06] bg-[#070B0A] p-0.5">
            {(['all', 'twitch', 'kick'] as const).map((tab) => {
              const active = platformFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPlatformFilter(tab)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 font-sans text-xs font-medium transition cursor-pointer',
                    active
                      ? tab === 'kick'
                        ? 'border border-emerald-500/25 bg-emerald-500/15 text-emerald-300'
                        : tab === 'twitch'
                          ? 'border border-purple-500/25 bg-purple-500/15 text-purple-300'
                          : 'border border-white/15 bg-white/10 text-white'
                      : 'text-[#94A39F] hover:text-[#F4F7F6]'
                  )}
                >
                  {tab === 'twitch' && <SiTwitch className="h-3 w-3" />}
                  {tab === 'kick' && <SiKick className="h-3 w-3" />}
                  {tab === 'all' ? 'Todas' : tab === 'twitch' ? 'Twitch' : 'Kick'}
                </button>
              );
            })}
          </div>

          <DarkSelect
            value={daysFilter}
            onChange={(next) => setDaysFilter(next)}
            ariaLabel="Período dos meus clipes"
            leadingIcon={<Calendar className="h-3.5 w-3.5" />}
            options={[
              { value: 'all', label: 'Todo o período' },
              { value: '7', label: 'Últimos 7 dias', shortLabel: '7 dias' },
              { value: '30', label: 'Últimos 30 dias', shortLabel: '30 dias' },
              { value: '90', label: 'Últimos 90 dias', shortLabel: '90 dias' }
            ]}
          />

          <SegmentedPills
            value={sortOrder}
            onChange={(next) => setSortOrder(next)}
            ariaLabel="Ordenar meus clipes"
            options={[
              {
                value: 'date',
                label: 'Mais recentes',
                icon: <Clock className="h-3.5 w-3.5" />
              },
              {
                value: 'views',
                label: 'Mais vistos',
                icon: <Eye className="h-3.5 w-3.5" />
              },
              {
                value: 'velocity',
                label: 'Mais virais',
                icon: <Flame className="h-3.5 w-3.5" />
              }
            ]}
          />

          {/* Buscar meus clipes dentro de um canal específico (mesmo se não seguir) */}
          <form
            onSubmit={handleChannelSearchSubmit}
            className="flex min-w-[230px] flex-1 items-stretch"
          >
            <div className="relative flex flex-1 items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#647470]" />
              <input
                type="text"
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                placeholder="Filtrar ou buscar canal que você clipou (ex: gaules, coringa)..."
                className="h-8 w-full rounded-l-xl border border-white/[0.08] bg-[#070B0A] pr-7 pl-8 font-sans text-xs text-[#F4F7F6] placeholder:text-[#647470] outline-none focus:border-violet-400/45"
              />
              {(channelInput || activeChannelQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setChannelInput('');
                    setActiveChannelQuery('');
                  }}
                  aria-label="Limpar filtro de canal"
                  className="absolute right-2 text-[#94A39F] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-8 shrink-0 rounded-r-xl bg-[#7C3AED] px-3 font-sans text-xs font-medium text-white transition hover:bg-[#6D28D9] cursor-pointer"
            >
              Buscar canal
            </button>
          </form>
        </div>

        {/* Caso o usuário não tenha conectado OAuth em uma das redes, permite informar seu @nick manualmente */}
        {(!identities.twitch?.connected || !identities.kick?.connected) && (
          <form
            onSubmit={handleManualIdentitySubmit}
            className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.05] bg-[#070B0A]/80 p-2.5 text-xs"
          >
            <span className="text-[#94A39F]">
              Buscar também pelo seu @nick de clipador:
            </span>
            {!identities.twitch?.connected && (
              <input
                type="text"
                value={manualTwitchNick}
                onChange={(e) => setManualTwitchNick(e.target.value)}
                placeholder="Seu nick na Twitch"
                className="h-7 rounded-lg border border-white/[0.08] bg-[#0F1715] px-2.5 text-xs text-white placeholder:text-[#647470] outline-none focus:border-purple-400/45"
              />
            )}
            {!identities.kick?.connected && (
              <input
                type="text"
                value={manualKickNick}
                onChange={(e) => setManualKickNick(e.target.value)}
                placeholder="Seu nick na Kick"
                className="h-7 rounded-lg border border-white/[0.08] bg-[#0F1715] px-2.5 text-xs text-white placeholder:text-[#647470] outline-none focus:border-emerald-400/45"
              />
            )}
            <button
              type="submit"
              className="h-7 rounded-lg border border-white/[0.08] bg-[#141E1B] px-2.5 text-xs font-medium text-white transition hover:border-emerald-400/30 cursor-pointer"
            >
              Aplicar
            </button>
          </form>
        )}
        </>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.06] pt-4">
            <SegmentedPills
              value={jobStatusFilter}
              onChange={(next) => setJobStatusFilter(next)}
              ariaLabel="Filtrar cortes publicados por status"
              options={[
                { value: 'all', label: `Todos (${publishJobs.length})` },
                {
                  value: 'published',
                  label: `Publicados (${publishJobs.filter((j) => j.status === 'published').length})`
                },
                {
                  value: 'processing',
                  label: `Em fila (${publishJobs.filter((j) => j.status === 'pending' || j.status === 'publishing').length})`
                },
                {
                  value: 'failed',
                  label: `Com erro (${publishJobs.filter((j) => j.status === 'error').length})`
                }
              ]}
            />
            <span className="text-xs text-[#94A39F]">
              Histórico salvo no banco de dados dos cortes 9:16 enviados pelas suas contas conectadas.
            </span>
          </div>
        )}
      </div>

      {activeViewSection === 'published' ? (
        (() => {
          const filteredJobs = publishJobs.filter((job) => {
            if (jobStatusFilter === 'published') {
              return job.status === 'published';
            }
            if (jobStatusFilter === 'processing') {
              return job.status === 'pending' || job.status === 'publishing';
            }
            if (jobStatusFilter === 'failed') {
              return job.status === 'error';
            }
            return true;
          });

          if (jobsLoading && publishJobs.length === 0) {
            return (
              <div className="bento-card flex flex-col items-center justify-center gap-3 py-14 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                <p className="text-sm font-semibold text-[#F4F7F6]">
                  Carregando histórico de cortes enviados ao TikTok...
                </p>
              </div>
            );
          }

          if (filteredJobs.length === 0) {
            return (
              <div className="bento-card border-dashed px-6 py-12 text-center">
                <Send className="mx-auto h-7 w-7 text-violet-300" />
                <p className="mt-2.5 text-sm font-semibold text-[#F4F7F6]">
                  {publishJobs.length === 0
                    ? 'Nenhum corte 9:16 enviado ao TikTok registrado ainda'
                    : 'Nenhum envio encontrado para este filtro de status'}
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#94A39F]">
                  Abra qualquer clipe no Estúdio Vertical 9:16 e clique em Publicar no TikTok para acompanhar o status e o link direto aqui.
                </p>
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {filteredJobs.map((job) => {
                const isDone = job.status === 'published';
                const isErr = job.status === 'error';
                return (
                  <article
                    key={job.id}
                    className="bento-card flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                            isDone
                              ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                              : isErr
                                ? 'border-rose-400/30 bg-rose-500/15 text-rose-300'
                                : 'border-violet-400/30 bg-violet-500/15 text-violet-200'
                          )}
                        >
                          {isDone ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : isErr ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          {isDone ? 'Publicado' : isErr ? 'Erro no envio' : 'Processando'}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#647470]">
                          {formatClipCreatedDay(job.createdAt)}
                        </span>
                      </div>

                      <h3
                        title={job.clipTitle}
                        className="mt-3 line-clamp-2 text-sm font-semibold text-[#F4F7F6]"
                      >
                        {job.clipTitle || 'Corte Vertical 9:16'}
                      </h3>

                      <div className="mt-3 space-y-1.5">
                        {(job.targets || []).map((t) => (
                          <div
                            key={`${job.id}:${t.provider}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-[#090E0D] px-3 py-2 text-xs"
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-[#F4F7F6]">
                              {t.provider === 'tiktok' ? (
                                <SiTiktok className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                              ) : t.provider === 'instagram' ? (
                                <SiInstagram className="h-3.5 w-3.5 shrink-0 text-pink-400" />
                              ) : (
                                <SiYoutube className="h-3.5 w-3.5 shrink-0 text-red-400" />
                              )}
                              <span className="truncate font-mono text-[11px]">
                                {t.handle || t.provider}
                              </span>
                            </span>

                            {t.externalUrl ? (
                              <a
                                href={t.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-300 hover:text-emerald-200"
                              >
                                Abrir post
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : t.status === 'published' ? (
                              <Link
                                href="/analytics"
                                className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-300 hover:text-emerald-200"
                              >
                                Ver Analytics →
                              </Link>
                            ) : (
                              <span className="shrink-0 font-mono text-[10px] text-[#94A39F]">
                                {t.status}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {isErr &&
                        job.targets?.some((t) => Boolean(t.errorMessage)) && (
                          <p className="mt-2.5 rounded-lg border border-rose-500/20 bg-rose-500/[0.07] px-2.5 py-1.5 text-[11px] text-rose-200">
                            {job.targets.find((t) => t.errorMessage)?.errorMessage}
                          </p>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })()
      ) : null}

      {activeViewSection === 'authored' && (
      <>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && visibleClips.length === 0 ? (
        <div className="bento-card flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
          <p className="text-sm font-semibold text-[#F4F7F6]">
            Carregando seus clipes indexados e verificando canais prioritários...
          </p>
          <p className="text-xs text-[#94A39F]">
            Os primeiros resultados aparecem em poucos segundos enquanto os demais canais rodam em 2º plano.
          </p>
        </div>
      ) : !hasAnyIdentity && visibleClips.length === 0 ? (
        <div className="bento-card border-dashed px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#F4F7F6]">
            Conecte sua conta da Twitch ou da Kick para listar automaticamente os clipes que você fez
          </p>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-[#94A39F]">
            Ou digite seu @nick no campo acima junto com o canal que você clipou para localizar seus cortes.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <a
              href="/auth/twitch"
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/20 px-4 text-xs font-medium text-purple-200 transition hover:bg-purple-500/30 hover:text-white"
            >
              <SiTwitch className="h-3.5 w-3.5" />
              Conectar Twitch
            </a>
            <a
              href="/auth/kick"
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/20 px-4 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/30 hover:text-white"
            >
              <SiKick className="h-3.5 w-3.5" />
              Conectar Kick
            </a>
          </div>
        </div>
      ) : visibleClips.length === 0 && backgroundScanning ? (
        <div className="bento-card flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
          <p className="text-sm font-semibold text-[#F4F7F6]">
            Vasculhando seus canais seguidos em tempo real (
            <span className="font-mono tabular-nums text-emerald-300">{scannedSum}</span> de{' '}
            <span className="font-mono tabular-nums">{totalSum}</span>)...
          </p>
          <p className="mx-auto max-w-md text-xs text-[#94A39F]">
            Assim que o primeiro clipe criado por você for encontrado, ele aparece na tela imediatamente e fica salvo para abertura instantânea nas próximas vezes.
          </p>
        </div>
      ) : visibleClips.length === 0 ? (
        <div className="bento-card border-dashed px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#F4F7F6]">
            Nenhum clipe feito por você foi encontrado nos canais verificados
            {activeChannelQuery ? ` (canal "${activeChannelQuery}")` : ''}.
          </p>
          <p className="mx-auto mt-1.5 max-w-xl text-xs text-[#94A39F]">
            Dica: se você clipou um streamer que não está na sua lista de seguidos, digite o nome do canal no campo{' '}
            <strong className="text-white">&ldquo;Buscar canal&rdquo;</strong> acima para vasculhar até 500 clipes desse streamer.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-7 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleClips.map((clip) => {
            const accent = PLATFORM_ACCENT[clip.platform];
            const isDownloading = Boolean(downloadingIds[clip.id]);

            return (
              <article key={`${clip.platform}:${clip.id}`} className="group flex min-w-0 flex-col">
                <PlatformHoverFrame platform={clip.platform}>
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    aria-label={`Assistir seu clipe: ${clip.title}`}
                    className="relative block aspect-video w-full overflow-hidden bg-[#0C1211] text-left cursor-pointer"
                  >
                    <ResilientThumbnail
                      src={clip.thumbnail_url}
                      alt={clip.title}
                      fallbackAvatar={clip.broadcaster_avatar}
                      kind="clip"
                    />

                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                    />

                    <span className="absolute right-2.5 bottom-2.5 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#F4F7F6] backdrop-blur-md">
                      {formatClipBadgeClock(clip.duration)}
                    </span>

                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-md backdrop-blur-md">
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </span>
                  </button>
                </PlatformHoverFrame>

                {/* Metadados enxutos com Canal clipado, Dia e Minutos */}
                <div className="mt-2.5 flex items-start gap-2.5">
                  <StreamerAvatar
                    src={clip.broadcaster_avatar}
                    name={clip.broadcaster_name}
                    platform={clip.platform}
                    ringClassName="ring-[#070B0A]"
                  />
                  <div className="min-w-0 flex-1">
                    <h3
                      title={clip.title}
                      className={cn(
                        'truncate font-sans text-[13px] font-medium text-[#F4F7F6] transition-colors',
                        accent.groupHoverText
                      )}
                    >
                      {clip.title}
                    </h3>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#94A39F]">
                      <a
                        href={clip.channel_url || clip.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#F4F7F6]/90 transition-colors hover:text-white"
                      >
                        {clip.broadcaster_name}
                      </a>
                      <PlatformSemanticPill platform={clip.platform} compact />
                      <span className="font-mono text-[11px] tabular-nums text-[#647470]">
                        {formatClipCreatedDay(clip.created_at)}
                      </span>
                      <span>·</span>
                      <span className="font-mono text-[11px] tabular-nums text-emerald-300">
                        {formatDurationInMinutesLabel(clip.duration)}
                      </span>
                    </div>
                    {clip.vod_offset != null && clip.vod_offset > 0 && (
                      <p className="mt-0.5 text-[11px] text-[#647470]">
                        VOD{' '}
                        <span className="font-mono tabular-nums">
                          {formatVodOffsetMinutesLabel(clip.vod_offset)}
                        </span>{' '}
                        ·{' '}
                        <span className="font-mono tabular-nums text-[#94A39F]">
                          {formatCompactNumber(clip.view_count)}
                        </span>{' '}
                        views
                      </p>
                    )}
                  </div>
                </div>

                {/* Barra de ações minimalista em 1 única linha */}
                <div className="mt-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenEditor(clip)}
                    title="Abrir no Estúdio Vertical 9:16"
                    className="inline-flex h-7.5 flex-1 items-center justify-center gap-1.5 rounded-lg border border-violet-400/25 bg-[#7C3AED]/20 px-2.5 text-xs font-medium text-violet-100 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-violet-300" />
                    <span className="font-mono tabular-nums">9:16</span>
                  </button>

                  {onSendToTikTok && (
                    <button
                      type="button"
                      onClick={() => onSendToTikTok(clip)}
                      title="Publicar no TikTok"
                      className="inline-flex h-7.5 items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#0C1211] px-2.5 text-xs font-medium text-[#F4F7F6] transition hover:border-emerald-400/25 hover:bg-[#141E1B] hover:text-white cursor-pointer"
                    >
                      <SiTiktok className="h-3 w-3 shrink-0 text-[#94A39F]" />
                      TikTok
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => onDownload(clip)}
                    title="Baixar MP4"
                    aria-label="Baixar MP4"
                    className="inline-flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-[#0C1211] text-[#94A39F] transition hover:border-emerald-400/25 hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Download className={cn('h-3.5 w-3.5', isDownloading && 'animate-pulse')} />
                  </button>

                  {(onSendToInstagram || onSendToYouTube || onSendToTikTok) && (
                    <div
                      title="Instagram Reels e YouTube Shorts — Em breve"
                      className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg border border-white/[0.05] bg-[#0C1211]/70 px-1.5 text-[10px] text-[#647470] select-none"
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
      </>
      )}
    </section>
  );
}
