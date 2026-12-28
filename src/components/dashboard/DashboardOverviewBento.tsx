'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bookmark,
  Check,
  Copy,
  Film,
  Flame,
  Info,
  Play,
  Smartphone,
  TrendingUp,
  Zap
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  PlatformSemanticPill,
  ResilientThumbnail,
  StreamerAvatar,
  groupLivestreamsForDisplay
} from './PlatformVisuals';
import {
  PlatformSplitBar,
  formatRelativeClipAge,
  formatViewsPerHourPtBr,
  pickMostExplosiveClip
} from './KpiBentoGrid';
import type { ClipItem, LivestreamItem, Platform, PlatformFilter } from '@/types/radar';

const FAVORITES_STORAGE_KEY = 'vr_favorite_clips_v1';

interface DashboardOverviewBentoProps {
  livestreams: LivestreamItem[];
  clips: ClipItem[];
  days: string;
  platformFilter: PlatformFilter;
  totalTwitchClips: number;
  totalKickClips: number;
  twitchLoading?: boolean;
  kickLoading?: boolean;
  monitoredChannelsCount: number;
  followedChannelsCount: number;
  onWatchClip: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onOpenEditor9x16: (clip: ClipItem) => void;
}

interface TimeBucketPoint {
  key: string;
  label: string;
  fullLabel: string;
  twitchViews: number;
  kickViews: number;
  totalViews: number;
  twitchClips: number;
  kickClips: number;
  totalClips: number;
}

function formatAxisCompact(value: number): string {
  const n = Number(value) || 0;
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k`;
  }
  return String(Math.round(n));
}

function formatClipDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function buildRealClipTimeSeries(clips: ClipItem[], daysStr: string): TimeBucketPoint[] {
  const now = Date.now();
  const daysNum = Math.max(1, parseInt(daysStr, 10) || 7);

  if (daysNum <= 1) {
    // Últimas 24h em 8 janelas reais de 3h
    const bucketCount = 8;
    const stepMs = 3 * 3600 * 1000;
    const startMs = now - bucketCount * stepMs;
    const buckets: TimeBucketPoint[] = Array.from({ length: bucketCount }, (_, idx) => {
      const bStart = new Date(startMs + idx * stepMs);
      const bEnd = new Date(startMs + (idx + 1) * stepMs);
      const hh = `${String(bEnd.getHours()).padStart(2, '0')}h`;
      const startHh = `${String(bStart.getHours()).padStart(2, '0')}:00`;
      const endHh = `${String(bEnd.getHours()).padStart(2, '0')}:00`;
      return {
        key: `h_${idx}`,
        label: hh,
        fullLabel: `Janela ${startHh} – ${endHh}`,
        twitchViews: 0,
        kickViews: 0,
        totalViews: 0,
        twitchClips: 0,
        kickClips: 0,
        totalClips: 0
      };
    });

    for (const c of clips) {
      const ts = new Date(c.created_at || 0).getTime();
      if (!Number.isFinite(ts) || ts < startMs) continue;
      const idx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor((ts - startMs) / stepMs))
      );
      const views = Number(c.view_count) || 0;
      buckets[idx].totalViews += views;
      buckets[idx].totalClips += 1;
      if (c.platform === 'kick') {
        buckets[idx].kickViews += views;
        buckets[idx].kickClips += 1;
      } else {
        buckets[idx].twitchViews += views;
        buckets[idx].twitchClips += 1;
      }
    }
    return buckets;
  }

  // 7 dias -> 7 buckets diários; 30 dias -> 10 buckets de 3 dias
  const bucketCount = daysNum <= 7 ? 7 : 10;
  const spanDaysPerBucket = daysNum <= 7 ? 1 : Math.ceil(daysNum / bucketCount);
  const stepMs = spanDaysPerBucket * 24 * 3600 * 1000;
  const endDay = new Date(now);
  endDay.setHours(23, 59, 59, 999);
  const endMs = endDay.getTime();
  const startMs = endMs - bucketCount * stepMs + 1;

  const buckets: TimeBucketPoint[] = Array.from({ length: bucketCount }, (_, idx) => {
    const bStart = new Date(startMs + idx * stepMs);
    const bEnd = new Date(Math.min(now, startMs + (idx + 1) * stepMs - 1));
    const shortEnd = bEnd.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const shortStart = bStart.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return {
      key: `d_${idx}`,
      label: shortEnd,
      fullLabel: spanDaysPerBucket > 1 ? `${shortStart} a ${shortEnd}` : shortEnd,
      twitchViews: 0,
      kickViews: 0,
      totalViews: 0,
      twitchClips: 0,
      kickClips: 0,
      totalClips: 0
    };
  });

  for (const c of clips) {
    const ts = new Date(c.created_at || 0).getTime();
    if (!Number.isFinite(ts) || ts < startMs) continue;
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((ts - startMs) / stepMs))
    );
    const views = Number(c.view_count) || 0;
    buckets[idx].totalViews += views;
    buckets[idx].totalClips += 1;
    if (c.platform === 'kick') {
      buckets[idx].kickViews += views;
      buckets[idx].kickClips += 1;
    } else {
      buckets[idx].twitchViews += views;
      buckets[idx].twitchClips += 1;
    }
  }

  return buckets;
}

export function DashboardOverviewBento({
  livestreams,
  clips,
  days,
  platformFilter,
  totalTwitchClips,
  totalKickClips,
  twitchLoading = false,
  kickLoading = false,
  monitoredChannelsCount,
  followedChannelsCount,
  onWatchClip,
  onOpenEditor9x16
}: DashboardOverviewBentoProps) {
  const [mounted, setMounted] = useState(false);
  // Toggle roxo: true = Twitch vs Kick (views); false = Views vs Volume de Clipes
  const [comparePlatformsMode, setComparePlatformsMode] = useState(true);
  const [secondaryComparisonMode, setSecondaryComparisonMode] = useState<
    'categories' | 'velocity_timeline'
  >('categories');
  const [barMetricMode, setBarMetricMode] = useState<'velocity' | 'views'>('velocity');
  const [topClipThumbError, setTopClipThumbError] = useState(false);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setMounted(true);
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') {
          setFavoriteIds(parsed);
        }
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  const onlineGroups = useMemo(() => {
    const grouped = groupLivestreamsForDisplay(livestreams.filter((s) => s.is_live));
    if (platformFilter === 'multistream') {
      return grouped.filter((g) => g.platforms.length > 1);
    }
    return grouped;
  }, [livestreams, platformFilter]);

  const uniqueLiveStreamersCount = onlineGroups.length;
  const activeStreamInstancesCount = useMemo(
    () => onlineGroups.reduce((acc, g) => acc + g.platforms.length, 0),
    [onlineGroups]
  );
  const totalViewersWatching = useMemo(
    () => onlineGroups.reduce((acc, g) => acc + g.total_viewer_count, 0),
    [onlineGroups]
  );
  const twitchLiveCount = useMemo(
    () => onlineGroups.filter((g) => Boolean(g.byPlatform.twitch?.is_live)).length,
    [onlineGroups]
  );
  const kickLiveCount = useMemo(
    () => onlineGroups.filter((g) => Boolean(g.byPlatform.kick?.is_live)).length,
    [onlineGroups]
  );
  const twitchLiveViewers = useMemo(
    () =>
      onlineGroups.reduce(
        (acc, g) => acc + Number(g.byPlatform.twitch?.viewer_count || 0),
        0
      ),
    [onlineGroups]
  );
  const kickLiveViewers = useMemo(
    () =>
      onlineGroups.reduce(
        (acc, g) => acc + Number(g.byPlatform.kick?.viewer_count || 0),
        0
      ),
    [onlineGroups]
  );

  const twitchInList = useMemo(
    () => clips.filter((c) => c.platform === 'twitch').length,
    [clips]
  );
  const kickInList = useMemo(
    () => clips.filter((c) => c.platform === 'kick').length,
    [clips]
  );
  const displayedTwitchCount =
    platformFilter === 'kick' ? 0 : Math.max(twitchInList, totalTwitchClips || 0);
  const displayedKickCount =
    platformFilter === 'twitch' ? 0 : Math.max(kickInList, totalKickClips || 0);
  const totalMonitoredClips = displayedTwitchCount + displayedKickCount;

  const channelsWithClipsCount = useMemo(() => {
    const set = new Set<string>();
    for (const c of clips) {
      const slug = (c.broadcaster_slug || c.broadcaster_name || '').toLowerCase();
      if (slug) set.add(`${c.platform}:${slug}`);
    }
    return set.size;
  }, [clips]);

  const topClip = useMemo(() => pickMostExplosiveClip(clips), [clips]);
  const topClipAge = formatRelativeClipAge(topClip?.created_at);

  useEffect(() => {
    setTopClipThumbError(false);
  }, [topClip?.id, topClip?.thumbnail_url]);

  const totalPeriodClipViews = useMemo(
    () => clips.reduce((acc, c) => acc + (Number(c.view_count) || 0), 0),
    [clips]
  );

  const avgViewsPerHour = useMemo(() => {
    if (clips.length === 0) return 0;
    const sum = clips.reduce((acc, c) => acc + (Number(c.views_per_hour) || 0), 0);
    return sum / clips.length;
  }, [clips]);

  const peakViewsPerHour = Number(topClip?.views_per_hour || 0);

  // Série temporal real agrupada por timestamps dos clipes
  const timeSeries = useMemo(
    () => buildRealClipTimeSeries(clips, days),
    [clips, days]
  );

  // Gauge semicircular real: cobertura de canais ativos com clipes entre canais verificados
  const verifiedChannelsDenominator = Math.max(
    channelsWithClipsCount,
    monitoredChannelsCount || 0,
    uniqueLiveStreamersCount || 1
  );
  const coveragePct = useMemo(() => {
    if (channelsWithClipsCount === 0) return 0;
    return Math.min(
      100,
      Math.max(4, Math.round((channelsWithClipsCount / verifiedChannelsDenominator) * 100))
    );
  }, [channelsWithClipsCount, verifiedChannelsDenominator]);

  // Linha 2 (Esquerda): Comparativo Twitch vs Kick por Categoria Ao Vivo (ou Clipes por Janela)
  const categoryComparisonSeries = useMemo(() => {
    const map = new Map<
      string,
      { label: string; twitch: number; kick: number; total: number }
    >();
    for (const st of livestreams) {
      if (!st.is_live) continue;
      const rawCat = (st.category || 'IRL / Geral').trim();
      const shortCat = rawCat.length > 14 ? `${rawCat.slice(0, 13)}…` : rawCat;
      const curr = map.get(rawCat) || {
        label: shortCat,
        twitch: 0,
        kick: 0,
        total: 0
      };
      const v = Number(st.viewer_count) || 0;
      if (st.platform === 'kick') curr.kick += v;
      else curr.twitch += v;
      curr.total += v;
      map.set(rawCat, curr);
    }
    const sorted = Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 7);
    if (sorted.length >= 2) return sorted;

    // Fallback limpo para os buckets reais de clipes caso haja <= 1 categoria online no momento
    return timeSeries.map((pt) => ({
      label: pt.label,
      twitch: pt.twitchClips,
      kick: pt.kickClips,
      total: pt.totalClips
    }));
  }, [livestreams, timeSeries]);

  const secondaryLineData = useMemo(() => {
    if (secondaryComparisonMode === 'velocity_timeline') {
      return timeSeries.map((pt) => ({
        label: pt.label,
        twitch: pt.twitchClips,
        kick: pt.kickClips
      }));
    }
    return categoryComparisonSeries;
  }, [secondaryComparisonMode, timeSeries, categoryComparisonSeries]);

  // Linha 2 (Centro): Gráfico de barras roxo elétrico com Top Streamers no período
  const topStreamersBarData = useMemo(() => {
    const byStreamer = new Map<
      string,
      {
        name: string;
        shortName: string;
        platform: Platform;
        views: number;
        peakVph: number;
        clipsCount: number;
      }
    >();

    for (const c of clips) {
      const key = `${c.platform}:${(c.broadcaster_slug || c.broadcaster_name || '').toLowerCase()}`;
      const displayName = c.broadcaster_name || c.broadcaster_slug || 'Canal';
      const existing = byStreamer.get(key) || {
        name: displayName,
        shortName: displayName.length > 9 ? `${displayName.slice(0, 8)}…` : displayName,
        platform: c.platform,
        views: 0,
        peakVph: 0,
        clipsCount: 0
      };
      existing.views += Number(c.view_count) || 0;
      existing.peakVph = Math.max(existing.peakVph, Number(c.views_per_hour) || 0);
      existing.clipsCount += 1;
      byStreamer.set(key, existing);
    }

    return Array.from(byStreamer.values())
      .sort((a, b) =>
        barMetricMode === 'velocity' ? b.peakVph - a.peakVph : b.views - a.views
      )
      .slice(0, 8)
      .map((item) => ({
        ...item,
        metric: barMetricMode === 'velocity' ? Math.round(item.peakVph) : item.views
      }));
  }, [clips, barMetricMode]);

  // Linha 2 (Direita): Top 4 clipes mais virais para as barras de progresso
  const topRankedClips = useMemo(() => {
    return [...clips]
      .sort((a, b) => {
        const diff = (Number(b.views_per_hour) || 0) - (Number(a.views_per_hour) || 0);
        if (diff !== 0) return diff;
        return (Number(b.view_count) || 0) - (Number(a.view_count) || 0);
      })
      .slice(0, 4);
  }, [clips]);

  // Linha 3: Clipes em Alta (top 8)
  const trendingClips = useMemo(() => {
    return [...clips]
      .sort((a, b) => {
        const diff = (Number(b.views_per_hour) || 0) - (Number(a.views_per_hour) || 0);
        if (diff !== 0) return diff;
        return (Number(b.view_count) || 0) - (Number(a.view_count) || 0);
      })
      .slice(0, 8);
  }, [clips]);

  const channelsMetricTooltip = useMemo(() => {
    const verified = monitoredChannelsCount || channelsWithClipsCount;
    if (followedChannelsCount && followedChannelsCount > verified) {
      return `Dos ${followedChannelsCount} canais em SEGUINDO, o radar varreu os ${verified} canais prioritários (ao vivo e mais ativos) no período — ${channelsWithClipsCount} com clipes retornados.`;
    }
    return `${channelsWithClipsCount} canais com clipes ativos entre ${verified} canais verificados no período.`;
  }, [monitoredChannelsCount, channelsWithClipsCount, followedChannelsCount]);

  const periodBadgeLabel =
    days === '1' ? 'Últimas 24h' : days === '30' ? 'Últimos 30d' : 'Últimos 7d';

  function toggleFavorite(clipKey: string) {
    setFavoriteIds((prev) => {
      const next = { ...prev, [clipKey]: !prev[clipKey] };
      if (!next[clipKey]) delete next[clipKey];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function copyClipLink(clip: ClipItem) {
    try {
      await navigator.clipboard.writeText(clip.url || clip.video_url || window.location.href);
      const key = `${clip.platform}:${clip.id}`;
      setCopiedClipId(key);
      setTimeout(() => {
        setCopiedClipId((curr) => (curr === key ? null : curr));
      }, 1800);
    } catch {
      // ignore
    }
  }

  const twitchSharePct =
    totalViewersWatching > 0
      ? Math.round((twitchLiveViewers / totalViewersWatching) * 100)
      : twitchLiveCount + kickLiveCount > 0
        ? Math.round((twitchLiveCount / (twitchLiveCount + kickLiveCount)) * 100)
        : 50;

  return (
    <div className="space-y-4">
      {/* 1. BENTO GRID — LINHA 1 (50% | 28% | 22%) — Visão Executiva sem grade de lives */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.28fr_0.74fr_0.58fr]">
        {/* Bloco 1 (~50%): Atividade & Clipes (Spline Verde Esmeralda Neon + Toggle Roxo) */}
        <section className="bento-card bento-card-interactive flex flex-col justify-between p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
                  Atividade & Clipes
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-[#94A39F]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                    {comparePlatformsMode ? 'Kick (views)' : 'Views totais'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full border border-dashed border-violet-300 bg-violet-400/50" />
                    {comparePlatformsMode ? 'Twitch (views)' : 'Clipes criados'}
                  </span>
                </div>
              </div>
              <p className="mt-0.5 font-sans text-xs text-[#647470]">
                Evolução agrupada pelos timestamps reais dos clipes ({periodBadgeLabel})
              </p>
            </div>

            {/* Toggle switch roxo elétrico */}
            <div className="flex items-center gap-2">
              <span className="font-sans text-[11px] font-medium text-[#94A39F]">
                {comparePlatformsMode ? 'Twitch × Kick' : 'Views × Clipes'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={comparePlatformsMode}
                aria-label="Alternar métrica de comparação do gráfico principal"
                onClick={() => setComparePlatformsMode((v) => !v)}
                className={cn(
                  'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition cursor-pointer',
                  comparePlatformsMode
                    ? 'border-violet-400/40 bg-[#7C3AED] shadow-[0_0_14px_rgba(124,58,237,0.45)]'
                    : 'border-white/10 bg-[#0F1715]'
                )}
              >
                <span
                  className={cn(
                    'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                    comparePlatformsMode ? 'translate-x-4.5' : 'translate-x-0.5'
                  )}
                />
              </button>
            </div>
          </div>

          <div className="mt-4 h-[230px] w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={timeSeries}
                  margin={{ top: 10, right: 10, left: -14, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="vrEmeraldAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity={0.34} />
                      <stop offset="65%" stopColor="#10B981" stopOpacity={0.08} />
                      <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <filter id="vrEmeraldLineGlow" x="-10%" y="-20%" width="120%" height="140%">
                      <feDropShadow
                        dx="0"
                        dy="4"
                        stdDeviation="5"
                        floodColor="#10B981"
                        floodOpacity="0.45"
                      />
                    </filter>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(255,255,255,0.045)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fill: '#647470',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)'
                    }}
                  />
                  <YAxis
                    yAxisId="left"
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisCompact}
                    tick={{
                      fill: '#647470',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)'
                    }}
                  />
                  {!comparePlatformsMode && (
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatAxisCompact}
                      tick={{
                        fill: '#A78BFA',
                        fontSize: 10,
                        fontFamily: 'var(--font-mono)'
                      }}
                    />
                  )}
                  <Tooltip
                    cursor={{ stroke: 'rgba(52,211,153,0.22)', strokeWidth: 1 }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as TimeBucketPoint | undefined;
                      if (!pt) return null;
                      return (
                        <div className="rounded-xl border border-emerald-400/25 bg-[#070B0A]/95 px-3 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
                          <p className="font-sans font-semibold text-[#F4F7F6]">
                            {pt.fullLabel}
                          </p>
                          <div className="mt-1.5 space-y-1 text-[11px]">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-emerald-300">Kick views</span>
                              <span className="font-mono font-semibold tabular-nums text-[#F4F7F6]">
                                {pt.kickViews.toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-purple-300">Twitch views</span>
                              <span className="font-mono font-semibold tabular-nums text-[#F4F7F6]">
                                {pt.twitchViews.toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-1">
                              <span className="text-[#94A39F]">Clipes publicados</span>
                              <span className="font-mono tabular-nums text-emerald-200">
                                {pt.totalClips} (T {pt.twitchClips} · K {pt.kickClips})
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey={comparePlatformsMode ? 'kickViews' : 'totalViews'}
                    stroke="#34D399"
                    strokeWidth={2.4}
                    fill="url(#vrEmeraldAreaGrad)"
                    filter="url(#vrEmeraldLineGlow)"
                    activeDot={{
                      r: 4.5,
                      fill: '#34D399',
                      stroke: '#050908',
                      strokeWidth: 2
                    }}
                  />
                  <Line
                    yAxisId={comparePlatformsMode ? 'left' : 'right'}
                    type="monotone"
                    dataKey={comparePlatformsMode ? 'twitchViews' : 'totalClips'}
                    stroke="#A78BFA"
                    strokeWidth={1.9}
                    strokeDasharray="5 5"
                    dot={false}
                    activeDot={{
                      r: 4,
                      fill: '#A78BFA',
                      stroke: '#050908',
                      strokeWidth: 2
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#0F1715]/60" />
            )}
          </div>
        </section>

        {/* Bloco 2 (~28%): Resumo do Período + 2 Mini KPI Cards com Chips Luminosos */}
        <div className="flex flex-col gap-3">
          {/* Card Superior: Resumo do Período + atalho simples para /ao-vivo */}
          <section className="bento-card bento-card-interactive flex-1 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="font-sans text-xs font-semibold tracking-tight text-[#F4F7F6]">
                  Resumo do Período
                </h3>
                <span className="rounded-md border border-white/[0.06] bg-[#0F1715] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#94A39F]">
                  {periodBadgeLabel}
                </span>
              </div>
              <Link
                href="/ao-vivo"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-sans text-[11px] font-medium text-emerald-300 transition hover:border-emerald-400/40 hover:bg-emerald-500/18 hover:text-white"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                <span className="font-mono tabular-nums">{uniqueLiveStreamersCount}</span>
                <span>Ver ao vivo</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="font-sans text-[11px] text-[#94A39F]">Audiência ao vivo</p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#F4F7F6]">
                  {formatCompactNumber(totalViewersWatching)}
                </p>
                <p className="mt-0.5 font-sans text-[11px] text-[#647470]">
                  <span className="font-mono tabular-nums text-[#F4F7F6]">
                    {uniqueLiveStreamersCount}
                  </span>{' '}
                  canais ·{' '}
                  <span className="font-mono tabular-nums text-[#F4F7F6]">
                    {activeStreamInstancesCount}
                  </span>{' '}
                  streams
                </p>
              </div>

              <div>
                <p className="font-sans text-[11px] text-[#94A39F]">Views em clipes</p>
                <p className="mt-0.5 font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-300">
                  {formatCompactNumber(totalPeriodClipViews)}
                </p>
                <p className="mt-0.5 font-sans text-[11px] text-[#647470]">
                  média{' '}
                  <span className="font-mono tabular-nums text-[#F4F7F6]">
                    {formatViewsPerHourPtBr(avgViewsPerHour)}/h
                  </span>
                </p>
              </div>
            </div>

            {/* Barra proporcional Twitch (roxo) vs Kick (esmeralda) */}
            <div className="mt-3.5 space-y-1.5 border-t border-white/[0.05] pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-sans text-purple-300">
                  Twitch{' '}
                  <span className="font-mono tabular-nums">
                    {twitchLiveCount} ({formatCompactNumber(twitchLiveViewers)})
                  </span>
                </span>
                <span className="font-sans text-emerald-300">
                  Kick{' '}
                  <span className="font-mono tabular-nums">
                    {kickLiveCount} ({formatCompactNumber(kickLiveViewers)})
                  </span>
                </span>
              </div>
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  style={{ width: `${twitchSharePct}%` }}
                  className="h-full bg-[#8B5CF6] transition-all duration-300"
                />
                <div
                  style={{ width: `${100 - twitchSharePct}%` }}
                  className="h-full bg-emerald-400 transition-all duration-300"
                />
              </div>
            </div>
          </section>

          {/* 2 Mini KPI Cards lado a lado */}
          <div className="grid grid-cols-2 gap-3">
            {/* Mini KPI 1: Clipes Monitorados (T · K real corrigido) */}
            <section className="bento-card bento-card-interactive flex flex-col justify-between p-3.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/12 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.2)]">
                  <Activity className="h-3.5 w-3.5" />
                </span>
                <span
                  title={channelsMetricTooltip}
                  className="inline-flex cursor-help items-center gap-1 rounded-md border border-white/[0.05] bg-[#0F1715] px-1.5 py-0.5 text-[10px] text-[#94A39F]"
                >
                  <span className="font-mono tabular-nums text-[#F4F7F6]">
                    {channelsWithClipsCount}
                  </span>
                  <span>canais</span>
                  <Info className="h-2.5 w-2.5 text-[#647470]" />
                </span>
              </div>

              <div className="mt-2.5">
                <p className="font-sans text-[11px] text-[#94A39F]">Clipes monitorados</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-[#F4F7F6]">
                  {totalMonitoredClips.toLocaleString('pt-BR')}
                </p>
                <div className="mt-1.5">
                  <PlatformSplitBar
                    twitchCount={displayedTwitchCount}
                    kickCount={displayedKickCount}
                    twitchLoading={platformFilter !== 'kick' && twitchLoading}
                    kickLoading={platformFilter !== 'twitch' && kickLoading}
                    barWidthClassName="w-10"
                  />
                </div>
              </div>
            </section>

            {/* Mini KPI 2: Velocidade / Pico (views/h) */}
            <section className="bento-card bento-card-interactive flex flex-col justify-between p-3.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/15 text-violet-300 shadow-[0_0_16px_rgba(139,92,246,0.22)]">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
                {topClip && <PlatformSemanticPill platform={topClip.platform} compact />}
              </div>

              <div className="mt-2.5">
                <p className="font-sans text-[11px] text-[#94A39F]">Pico de velocidade</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-[#F4F7F6]">
                  {formatViewsPerHourPtBr(peakViewsPerHour)}
                  <span className="ml-0.5 text-xs font-normal text-emerald-300">/h</span>
                </p>
                <p className="mt-1.5 truncate font-sans text-[11px] text-[#647470]">
                  {topClip ? topClip.broadcaster_name : 'Aguardando clipes'}
                </p>
              </div>
            </section>
          </div>
        </div>

        {/* Bloco 3 (~22%): Gauge Semicircular em Verde Esmeralda com Glow */}
        <section className="bento-card bento-card-interactive flex flex-col justify-between p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
                Radar de Atividade
              </h3>
              <p className="mt-0.5 font-sans text-xs text-[#647470]">
                Canais com clipes virais
              </p>
            </div>
            <span className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300">
              {channelsWithClipsCount}/{verifiedChannelsDenominator}
            </span>
          </div>

          <div className="relative mx-auto my-2 flex h-[155px] w-full max-w-[230px] items-center justify-center">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <defs>
                    <linearGradient id="vrGaugeEmerald" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#059669" />
                      <stop offset="55%" stopColor="#10B981" />
                      <stop offset="100%" stopColor="#34D399" />
                    </linearGradient>
                  </defs>
                  <Pie
                    data={[
                      { name: 'Ativos', value: coveragePct },
                      { name: 'Restante', value: Math.max(0, 100 - coveragePct) }
                    ]}
                    dataKey="value"
                    cx="50%"
                    cy="76%"
                    startAngle={180}
                    endAngle={0}
                    innerRadius="70%"
                    outerRadius="95%"
                    paddingAngle={0}
                    cornerRadius={8}
                    stroke="none"
                  >
                    <Cell fill="url(#vrGaugeEmerald)" />
                    <Cell fill="rgba(255,255,255,0.06)" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-24 w-44 animate-pulse rounded-t-full bg-[#0F1715]" />
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center text-center">
              <span className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-[#F4F7F6]">
                {coveragePct}%
              </span>
              <span className="mt-0.5 font-sans text-[11px] text-[#94A39F]">
                cobertura ativa
              </span>
            </div>
          </div>

          <div className="bento-tile flex items-center justify-between px-3 py-2 text-[11px]">
            <span className="font-sans text-[#94A39F]">Seguindo no radar</span>
            <span className="font-mono font-semibold tabular-nums text-[#F4F7F6]">
              {followedChannelsCount} canais
            </span>
          </div>
        </section>
      </div>

      {/* 3. BENTO GRID — LINHA 2 (36% | 34% | 30%) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[0.94fr_0.88fr_0.78fr]">
        {/* Esquerda (~36%): Comparativo Twitch vs Kick */}
        <section className="bento-card bento-card-interactive flex flex-col justify-between p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
                Comparativo Twitch vs Kick
              </h3>
              <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[#94A39F]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Kick
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-purple-400" />
                  Twitch
                </span>
              </div>
            </div>

            <select
              value={secondaryComparisonMode}
              onChange={(e) =>
                setSecondaryComparisonMode(
                  e.target.value as 'categories' | 'velocity_timeline'
                )
              }
              aria-label="Critério do comparativo Twitch vs Kick"
              className="h-7.5 rounded-lg border border-white/[0.06] bg-[#0F1715] px-2.5 font-sans text-[11px] font-medium text-[#94A39F] outline-none transition hover:border-emerald-400/25 hover:text-[#F4F7F6] cursor-pointer"
            >
              <option value="categories">Audiência por categoria</option>
              <option value="velocity_timeline">Volume de clipes</option>
            </select>
          </div>

          <div className="mt-4 h-[205px] w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={secondaryLineData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="rgba(255,255,255,0.045)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fill: '#647470',
                      fontSize: 10,
                      fontFamily:
                        secondaryComparisonMode === 'categories'
                          ? 'var(--font-sans)'
                          : 'var(--font-mono)'
                    }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisCompact}
                    tick={{
                      fill: '#647470',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)'
                    }}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="rounded-xl border border-white/10 bg-[#070B0A]/95 px-3 py-2 text-xs shadow-xl backdrop-blur-xl">
                          <p className="font-sans font-semibold text-[#F4F7F6]">{label}</p>
                          <div className="mt-1 space-y-0.5 text-[11px]">
                            {payload.map((entry) => (
                              <div
                                key={String(entry.dataKey)}
                                className="flex items-center justify-between gap-4"
                              >
                                <span
                                  className={
                                    entry.dataKey === 'kick'
                                      ? 'text-emerald-300'
                                      : 'text-purple-300'
                                  }
                                >
                                  {entry.dataKey === 'kick' ? 'Kick' : 'Twitch'}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-[#F4F7F6]">
                                  {Number(entry.value || 0).toLocaleString('pt-BR')}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="kick"
                    stroke="#34D399"
                    strokeWidth={2.3}
                    dot={{ r: 2.5, fill: '#34D399', strokeWidth: 0 }}
                    activeDot={{ r: 4.5, fill: '#34D399', stroke: '#050908', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="twitch"
                    stroke="#A78BFA"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 2, fill: '#A78BFA', strokeWidth: 0 }}
                    activeDot={{ r: 4, fill: '#A78BFA', stroke: '#050908', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#0F1715]/60" />
            )}
          </div>
        </section>

        {/* Centro (~34%): Engajamento / Volume (Barras Arredondadas em Gradiente Violeta Elétrico) */}
        <section className="bento-card bento-card-interactive flex flex-col justify-between p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-md border border-violet-400/30 bg-violet-500/20 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-violet-200">
                {days === '1' ? '24H' : days === '30' ? '30D' : '7D'}
              </span>
              <h3 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
                Top Streamers por Clipes
              </h3>
            </div>

            <div className="inline-flex rounded-lg border border-white/[0.06] bg-[#0F1715] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBarMetricMode('velocity')}
                className={cn(
                  'rounded-md px-2 py-0.5 font-sans font-medium transition cursor-pointer',
                  barMetricMode === 'velocity'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#94A39F] hover:text-[#F4F7F6]'
                )}
              >
                Views/h
              </button>
              <button
                type="button"
                onClick={() => setBarMetricMode('views')}
                className={cn(
                  'rounded-md px-2 py-0.5 font-sans font-medium transition cursor-pointer',
                  barMetricMode === 'views'
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#94A39F] hover:text-[#F4F7F6]'
                )}
              >
                Views
              </button>
            </div>
          </div>

          <div className="mt-4 h-[205px] w-full">
            {topStreamersBarData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/[0.06] text-xs text-[#647470]">
                Sem clipes suficientes neste filtro para ranquear canais.
              </div>
            ) : mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topStreamersBarData}
                  margin={{ top: 8, right: 6, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="vrVioletBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#A78BFA" stopOpacity={0.95} />
                      <stop offset="45%" stopColor="#8B5CF6" stopOpacity={0.9} />
                      <stop offset="100%" stopColor="#6D28D9" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(255,255,255,0.045)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="shortName"
                    axisLine={false}
                    tickLine={false}
                    tick={{
                      fill: '#94A39F',
                      fontSize: 10,
                      fontFamily: 'var(--font-sans)'
                    }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatAxisCompact}
                    tick={{
                      fill: '#647470',
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)'
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(139,92,246,0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0]?.payload as
                        | (typeof topStreamersBarData)[number]
                        | undefined;
                      if (!item) return null;
                      return (
                        <div className="rounded-xl border border-violet-400/30 bg-[#070B0A]/95 px-3 py-2.5 text-xs shadow-xl backdrop-blur-xl">
                          <div className="flex items-center gap-2">
                            <span className="font-sans font-semibold text-[#F4F7F6]">
                              {item.name}
                            </span>
                            <PlatformSemanticPill platform={item.platform} compact />
                          </div>
                          <div className="mt-1.5 space-y-0.5 text-[11px]">
                            <div className="flex justify-between gap-4">
                              <span className="text-[#94A39F]">Pico velocidade</span>
                              <span className="font-mono font-semibold tabular-nums text-emerald-300">
                                {formatViewsPerHourPtBr(item.peakVph)}/h
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-[#94A39F]">Visualizações</span>
                              <span className="font-mono tabular-nums text-[#F4F7F6]">
                                {item.views.toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-[#94A39F]">Clipes no período</span>
                              <span className="font-mono tabular-nums text-violet-300">
                                {item.clipsCount}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="metric"
                    fill="url(#vrVioletBarGrad)"
                    radius={[7, 7, 2, 2]}
                    maxBarSize={30}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#0F1715]/60" />
            )}
          </div>
        </section>

        {/* Direita (~30%): Clipe mais explosivo (Mini-thumb 9:16 clicável) + Ranking Top 4 */}
        <section className="bento-card bento-card-interactive flex flex-col justify-between p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-emerald-400" />
              <h3 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
                Clipe mais explosivo
              </h3>
            </div>
            {topClip && (
              <button
                type="button"
                onClick={() => onOpenEditor9x16(topClip)}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-400/30 bg-violet-500/15 px-2 py-0.5 font-sans text-[11px] font-medium text-violet-200 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
              >
                <Smartphone className="h-3 w-3" />
                <span>Estúdio</span>
                <span className="font-mono tabular-nums">9:16</span>
              </button>
            )}
          </div>

          {topClip ? (
            <>
              {/* Destaque com mini-thumbnail vertical 9:16 clicável */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => onOpenEditor9x16(topClip)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenEditor9x16(topClip);
                  }
                }}
                className="group bento-tile mt-3 flex cursor-pointer items-center gap-3 p-2.5 transition hover:border-emerald-400/30"
              >
                <div className="relative aspect-[9/16] w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#070B0A]">
                  {topClip.thumbnail_url && !topClipThumbError ? (
                    <img
                      src={topClip.thumbnail_url}
                      alt={topClip.title}
                      loading="lazy"
                      onError={() => setTopClipThumbError(true)}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#647470]">
                      <Film className="h-4 w-4" />
                    </div>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                    <Play className="h-3.5 w-3.5 fill-white text-white" />
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300">
                      <Zap className="h-2.5 w-2.5 fill-current" />
                      {formatViewsPerHourPtBr(topClip.views_per_hour)}/h
                    </span>
                    <PlatformSemanticPill platform={topClip.platform} compact />
                  </div>
                  <p
                    title={topClip.title}
                    className="mt-1 truncate font-sans text-xs font-semibold text-[#F4F7F6] group-hover:text-white"
                  >
                    {topClip.title}
                  </p>
                  <p className="mt-0.5 truncate font-sans text-[11px] text-[#94A39F]">
                    {topClip.broadcaster_name}
                    {' · '}
                    <span className="font-mono tabular-nums text-[#F4F7F6]">
                      {formatCompactNumber(topClip.view_count)}
                    </span>{' '}
                    views
                    {topClipAge ? ` · há ${topClipAge}` : ''}
                  </p>
                </div>
              </div>

              {/* Barras horizontais finas com Top 3–4 clipes mais virais */}
              <div className="mt-3 space-y-2">
                {topRankedClips.slice(0, 3).map((clip, index) => {
                  const maxVph = Math.max(1, Number(topRankedClips[0]?.views_per_hour) || 1);
                  const pct = Math.max(
                    10,
                    Math.min(100, Math.round(((Number(clip.views_per_hour) || 0) / maxVph) * 100))
                  );
                  return (
                    <button
                      key={`${clip.platform}:${clip.id}`}
                      type="button"
                      onClick={() => onWatchClip(clip.id, clip.platform, clip.video_url)}
                      className="group block w-full text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="min-w-0 flex-1 truncate font-sans text-[#94A39F] group-hover:text-[#F4F7F6]">
                          <span className="mr-1 font-mono tabular-nums text-[#647470]">
                            #{index + 1}
                          </span>
                          <strong className="font-medium text-[#F4F7F6]">
                            {clip.broadcaster_name}
                          </strong>{' '}
                          · {clip.title}
                        </span>
                        <span className="shrink-0 font-mono font-medium tabular-nums text-emerald-300">
                          {formatViewsPerHourPtBr(clip.views_per_hour)}/h
                        </span>
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          style={{ width: `${pct}%` }}
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            clip.platform === 'kick'
                              ? 'bg-gradient-to-r from-emerald-500 to-emerald-300'
                              : 'bg-gradient-to-r from-violet-500 to-purple-300'
                          )}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="my-auto py-8 text-center font-sans text-xs text-[#647470]">
              Nenhum clipe retornado para calcular o ranking viral neste período.
            </div>
          )}
        </section>
      </div>

      {/* 4. SEÇÃO INFERIOR — Clipes em Alta (Galeria Bento) */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-sans text-sm font-semibold tracking-tight text-[#F4F7F6]">
              Clipes em Alta
            </h2>
            <span className="rounded-md border border-white/[0.06] bg-[#0F1715] px-2 py-0.5 font-mono text-xs tabular-nums text-[#94A39F]">
              {clips.length}
            </span>
          </div>

          <Link
            href="/clipes"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.07] bg-[#0F1715] px-2.5 py-1 font-sans text-xs font-medium text-[#F4F7F6] transition hover:border-emerald-400/25 hover:text-emerald-200"
          >
            <span>Ver todos os clipes</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {trendingClips.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/[0.07] bg-[#0F1715]/60 py-10 text-center font-sans text-xs text-[#94A39F]">
            Nenhum clipe encontrado para os filtros atuais.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trendingClips.map((clip) => {
              const clipKey = `${clip.platform}:${clip.id}`;
              const isFav = Boolean(favoriteIds[clipKey]);
              const isCopied = copiedClipId === clipKey;

              return (
                <article
                  key={clipKey}
                  className="group flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0F1715]/85 transition duration-200 hover:border-emerald-400/25 hover:bg-[#131D1A]"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onWatchClip(clip.id, clip.platform, clip.video_url)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onWatchClip(clip.id, clip.platform, clip.video_url);
                      }
                    }}
                    className="relative aspect-video w-full cursor-pointer overflow-hidden bg-[#070B0A]"
                  >
                    <ResilientThumbnail
                      src={clip.thumbnail_url}
                      alt={clip.title}
                      fallbackAvatar={clip.broadcaster_avatar}
                      kind="clip"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
                    />

                    <div className="absolute top-2 left-2">
                      <PlatformSemanticPill platform={clip.platform} compact />
                    </div>

                    {clip.views_per_hour > 0 && (
                      <span className="absolute top-2 right-2 rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-300 backdrop-blur-md">
                        {formatViewsPerHourPtBr(clip.views_per_hour)}/h
                      </span>
                    )}

                    <span className="absolute bottom-2 left-2 rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 text-[10px] text-[#F4F7F6] backdrop-blur-md">
                      <span className="font-mono font-semibold tabular-nums">
                        {formatCompactNumber(clip.view_count)}
                      </span>{' '}
                      views
                    </span>

                    <span className="absolute right-2 bottom-2 rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#F4F7F6] backdrop-blur-md">
                      {formatClipDuration(clip.duration)}
                    </span>

                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md">
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div className="flex items-start gap-2">
                      <StreamerAvatar
                        src={clip.broadcaster_avatar}
                        name={clip.broadcaster_name}
                        platform={clip.platform}
                        size="sm"
                        ringClassName="ring-[#0F1715]"
                      />
                      <div className="min-w-0 flex-1">
                        <h3
                          title={clip.title}
                          className="truncate font-sans text-xs font-semibold text-[#F4F7F6] group-hover:text-white"
                        >
                          {clip.title}
                        </h3>
                        <p className="mt-0.5 truncate font-sans text-[11px] text-[#94A39F]">
                          {clip.broadcaster_name}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenEditor9x16(clip)}
                        className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg border border-violet-400/25 bg-[#7C3AED]/20 px-2.5 font-sans text-xs font-medium text-violet-100 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
                      >
                        <Smartphone className="h-3 w-3 text-violet-300" />
                        <span>Estúdio</span>
                        <span className="font-mono tabular-nums">9:16</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void copyClipLink(clip)}
                        title={isCopied ? 'Link copiado!' : 'Copiar link do clipe'}
                        aria-label="Copiar link do clipe"
                        className={cn(
                          'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer',
                          isCopied
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/[0.06] bg-[#0B1110] text-[#94A39F] hover:border-white/15 hover:text-white'
                        )}
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleFavorite(clipKey)}
                        title={isFav ? 'Remover dos favoritos' : 'Favoritar clipe'}
                        aria-label="Favoritar clipe"
                        className={cn(
                          'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer',
                          isFav
                            ? 'border-violet-400/35 bg-violet-500/20 text-violet-200'
                            : 'border-white/[0.06] bg-[#0B1110] text-[#94A39F] hover:border-white/15 hover:text-white'
                        )}
                      >
                        <Bookmark className={cn('h-3 w-3', isFav && 'fill-current')} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
