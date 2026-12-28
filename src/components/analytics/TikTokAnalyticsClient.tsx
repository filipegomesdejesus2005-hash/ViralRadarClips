'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Heart,
  Info,
  LayoutGrid,
  Link2,
  Menu,
  MessageCircle,
  Play,
  Radio,
  RefreshCw,
  Scissors,
  Share2,
  Sparkles,
  TrendingUp,
  Video,
  X,
  Zap
} from 'lucide-react';
import { SiTiktok } from 'react-icons/si';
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
import type {
  TikTokAnalyticsPayload,
  TikTokAnalyticsPeriod,
  TikTokVideoMetric
} from '@/lib/integrations/tiktokAnalytics';

type GallerySortKey = 'views' | 'likes' | 'engagement' | 'recent';
type SecondaryChartMode = 'comments_shares' | 'views_likes' | 'snapshots';

const PERIOD_OPTIONS: Array<{ id: TikTokAnalyticsPeriod; label: string; badge: string }> = [
  { id: '7d', label: '7d', badge: 'Últimos 7 dias' },
  { id: '30d', label: '30d', badge: 'Últimos 30 dias' },
  { id: '90d', label: '90d', badge: 'Últimos 90 dias' },
  { id: 'all', label: 'Tudo', badge: 'Todo o histórico' }
];

const BADGE_META: Record<
  TikTokVideoMetric['badges'][number],
  { label: string; className: string }
> = {
  most_viewed: {
    label: 'Mais visto',
    className: 'border-emerald-400/35 bg-emerald-500/20 text-emerald-200'
  },
  most_liked: {
    label: 'Mais curtido',
    className: 'border-purple-400/35 bg-purple-500/25 text-purple-200'
  },
  most_commented: {
    label: 'Mais comentado',
    className: 'border-cyan-400/35 bg-cyan-500/20 text-cyan-200'
  },
  top_engagement: {
    label: 'Top Engajamento',
    className: 'border-fuchsia-400/35 bg-fuchsia-500/25 text-fuchsia-200'
  }
};

export function formatPtBrCompact(value: number | null | undefined): string {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })} bi`;
  }
  if (abs >= 1_000_000) {
    return `${(num / 1_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })} mi`;
  }
  if (abs >= 1_000) {
    return `${(num / 1_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })} mil`;
  }
  return Math.round(num).toLocaleString('pt-BR');
}

export function formatPtBrAxis(value: number): string {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k`;
  }
  return String(Math.round(num));
}

export function formatPtBrPercent(value: number | null | undefined): string {
  const num = Number(value) || 0;
  return `${num.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  })}%`;
}

function formatDurationClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatShortDatePtBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  });
}

function formatSyncTimePtBr(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function ResilientVideoCover({
  src,
  alt
}: {
  src?: string | null;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
      />
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#0e1916] via-[#0b1110] to-[#13101c]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(16,185,129,0.14)_0%,transparent_55%),radial-gradient(circle_at_75%_80%,rgba(139,92,246,0.14)_0%,transparent_55%)]" />
      <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/20 bg-black/45 text-emerald-300">
        <SiTiktok className="h-4 w-4" />
      </span>
      <span className="relative z-10 mt-1.5 text-[11px] font-medium text-zinc-400">
        Capa TikTok
      </span>
    </div>
  );
}

function AccountAvatar({
  src,
  name
}: {
  src?: string | null;
  name: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className="h-6 w-6 rounded-full object-cover ring-1 ring-emerald-400/30"
      />
    );
  }

  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-400/25">
      {(name || 'TK').replace(/^@/, '').slice(0, 2).toUpperCase()}
    </span>
  );
}

function AnalyticsSkeletonGrid() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.28fr_0.74fr_0.58fr]">
        <div className="h-[310px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
        <div className="flex h-[310px] flex-col gap-3">
          <div className="flex-1 animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
          <div className="grid h-[126px] grid-cols-2 gap-3">
            <div className="animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
            <div className="animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
          </div>
        </div>
        <div className="h-[310px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.94fr_0.88fr_0.78fr]">
        <div className="h-[285px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
        <div className="h-[285px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
        <div className="h-[285px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
      </div>
      <div className="h-[280px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#0E1312]/90" />
    </div>
  );
}

export function TikTokAnalyticsClient() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [period, setPeriod] = useState<TikTokAnalyticsPeriod>('30d');
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [payload, setPayload] = useState<TikTokAnalyticsPayload | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Controles interativos dos gráficos Bento
  const [mainMetricToggle, setMainMetricToggle] = useState<'views' | 'likes'>('views');
  const [engagementGoalPct, setEngagementGoalPct] = useState<number>(15);
  const [secondaryMode, setSecondaryMode] =
    useState<SecondaryChartMode>('comments_shares');
  const [gallerySort, setGallerySort] = useState<GallerySortKey>('views');
  const [selectedVideo, setSelectedVideo] = useState<TikTokVideoMetric | null>(null);

  const loadAnalytics = useCallback(
    async (opts: {
      nextPeriod?: TikTokAnalyticsPeriod;
      nextDemo?: boolean;
      forceRefresh?: boolean;
    } = {}) => {
      const targetPeriod = opts.nextPeriod ?? period;
      const targetDemo = opts.nextDemo ?? demoMode;
      const force = Boolean(opts.forceRefresh);

      if (force) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const qs = new URLSearchParams({ period: targetPeriod });
        if (force) qs.set('refresh', '1');
        if (targetDemo) qs.set('demo', '1');

        const res = await fetch(`/api/analytics/tiktok?${qs.toString()}`, {
          cache: 'no-store'
        });
        const data = (await res.json()) as TikTokAnalyticsPayload & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Falha ao carregar analytics do TikTok.');
        }
        setPayload(data);
      } catch (err) {
        setBannerMessage({
          kind: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Erro inesperado ao carregar métricas do TikTok.'
        });
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [period, demoMode]
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const connected = params.get('connected');
      const integrationError = params.get('integration_error');
      if (connected === 'tiktok') {
        setBannerMessage({
          kind: 'success',
          text: 'Conta TikTok conectada com sucesso! Sincronizando métricas reais...'
        });
      } else if (integrationError) {
        setBannerMessage({
          kind: 'error',
          text: integrationError
        });
      }
      if (connected || integrationError) {
        params.delete('connected');
        params.delete('integration_error');
        const clean = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${clean ? `?${clean}` : ''}`
        );
      }
    }
    void loadAnalytics();
  }, [loadAnalytics]);

  const sortedGalleryVideos = useMemo(() => {
    const list = [...(payload?.videos || [])];
    if (gallerySort === 'likes') {
      return list.sort((a, b) => b.likeCount - a.likeCount || b.viewCount - a.viewCount);
    }
    if (gallerySort === 'engagement') {
      return list.sort(
        (a, b) => b.engagementRate - a.engagementRate || b.viewCount - a.viewCount
      );
    }
    if (gallerySort === 'recent') {
      return list.sort((a, b) => b.createTimeMs - a.createTimeMs);
    }
    return list.sort((a, b) => b.viewCount - a.viewCount);
  }, [payload?.videos, gallerySort]);

  const activePeriodMeta =
    PERIOD_OPTIONS.find((p) => p.id === period) || PERIOD_OPTIONS[1];

  const engRate = payload?.summary.engagementRate ?? 0;
  const clampedGaugeFill = Math.min(100, Math.max(0, (engRate / engagementGoalPct) * 100));
  const gaugeData = [
    { name: 'Engajamento', value: clampedGaugeFill },
    { name: 'Restante', value: Math.max(0, 100 - clampedGaugeFill) }
  ];

  const hasChartData =
    payload &&
    (payload.status === 'ok' || payload.status === 'demo') &&
    payload.videos.length > 0;

  const reconnectHref =
    payload?.reconnectUrl ||
    '/api/integrations/tiktok/connect?scopes=analytics&returnTo=/analytics';

  const navLinks = [
    { href: '/dashboard', label: 'Visão Geral', icon: <LayoutGrid className="h-4 w-4" />, active: false },
    { href: '/dashboard?tab=live', label: 'Ao Vivo', icon: <Radio className="h-4 w-4" />, active: false },
    { href: '/dashboard?tab=clips', label: 'Clipes', icon: <Flame className="h-4 w-4" />, active: false },
    { href: '/dashboard?tab=my-clips', label: 'Meus Clipes', icon: <Scissors className="h-4 w-4" />, active: false },
    { href: '/analytics', label: 'Analytics TikTok', icon: <BarChart3 className="h-4 w-4" />, active: true },
    { href: '/dashboard?tab=integrations', label: 'Integrações', icon: <Link2 className="h-4 w-4" />, active: false }
  ];

  const sidebarNav = (
    <div className="flex h-full flex-col justify-between border-r border-white/[0.06] bg-[#0B100F] text-zinc-100">
      <div>
        <div className="flex h-[53px] items-center justify-between border-b border-white/[0.06] px-4">
          <Link href="/dashboard" className="group flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-500/15 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.2)]">
              <Zap className="h-3.5 w-3.5 fill-emerald-300/20" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">
              Viral Radar
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Fechar menu"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-0.5 px-2.5 py-3">
          {navLinks.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMobileNavOpen(false)}
              className={cn(
                'relative flex h-8.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition',
                item.active
                  ? 'bg-[#131B19] text-white ring-1 ring-emerald-400/25 shadow-xs'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
              )}
            >
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 left-0 w-0.5 rounded-r-full bg-emerald-400"
                />
              )}
              <span className={item.active ? 'text-emerald-300' : 'text-zinc-500'}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>

      {/* Resumo da Conta TikTok no rodapé da sidebar */}
      <div className="border-t border-white/[0.06] bg-[#080C0B] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Canal Monitorado
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
            <SiTiktok className="h-2.5 w-2.5" />
            Display v2
          </span>
        </div>

        {payload?.account && !payload.isDemo ? (
          <div className="rounded-xl border border-white/[0.06] bg-[#0E1312] p-2.5">
            <div className="flex items-center gap-2">
              <AccountAvatar
                src={payload.account.avatarUrl}
                name={payload.account.handle}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-white">
                  {payload.account.handle}
                </div>
                <div className="truncate text-[11px] text-zinc-400">
                  {payload.accountStats?.followerCount != null ? (
                    <>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {formatPtBrCompact(payload.accountStats.followerCount)}
                      </span>{' '}
                      seguidores
                    </>
                  ) : (
                    payload.account.displayName
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <a
            href={reconnectHref}
            className="flex h-8.5 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white"
          >
            <SiTiktok className="h-3.5 w-3.5" />
            Conectar TikTok
          </a>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#070B0A] font-sans text-zinc-100">
      {/* Glow radial esmeralda sutil no topo */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-96 lg:left-60 bg-[radial-gradient(ellipse_62%_48%_at_48%_-12%,rgba(16,185,129,0.08)_0%,rgba(124,58,237,0.04)_48%,transparent_75%)]"
      />

      {/* Sidebar fixa Desktop */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col">
        {sidebarNav}
      </aside>

      {/* Drawer Mobile */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex h-dvh w-64 max-w-[84vw] flex-col shadow-2xl">
            {sidebarNav}
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="relative z-10 flex min-h-screen flex-col lg:pl-60">
        {/* Header Superior */}
        <header className="border-b border-white/[0.06] bg-[#070B0A]/85 px-4 py-3 backdrop-blur-md lg:px-6">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3">
            {/* Esquerda: Título Analytics + Badge da Conta Conectada */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Abrir menu"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-[#0E1312] text-zinc-300 hover:text-white lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  Analytics
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
                  <SiTiktok className="h-3 w-3" />
                  TikTok
                </span>
              </div>

              {payload?.account && (
                <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-[#0E1312]/90 py-1 pr-3 pl-1.5 text-xs">
                  <AccountAvatar
                    src={payload.account.avatarUrl}
                    name={payload.account.handle}
                  />
                  <span className="font-medium text-zinc-200">
                    {payload.account.handle}
                  </span>
                  {payload.accountStats?.followerCount != null && (
                    <span className="border-l border-white/10 pl-2 font-mono text-[11px] tabular-nums text-zinc-400">
                      {formatPtBrCompact(payload.accountStats.followerCount)} seg.
                    </span>
                  )}
                  {payload.isDemo && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.2 text-[10px] font-semibold text-amber-300">
                      DEMO
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Direita: Seletor de Período | Sincronizar Agora | Modo Demo | Novo Corte */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Pills 7d | 30d | 90d | Tudo */}
              <div className="inline-flex h-8.5 items-center rounded-xl border border-white/[0.06] bg-[#0E1312] p-0.5">
                {PERIOD_OPTIONS.map((opt) => {
                  const active = period === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPeriod(opt.id);
                        void loadAnalytics({ nextPeriod: opt.id });
                      }}
                      className={cn(
                        'h-7.5 rounded-lg px-2.5 text-xs font-medium transition cursor-pointer',
                        active
                          ? 'bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.4)]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Botão Sincronizar Agora com timestamp */}
              {!demoMode && (
                <button
                  type="button"
                  disabled={syncing || loading}
                  onClick={() => void loadAnalytics({ forceRefresh: true })}
                  title="Sincronizar dados agora com a API oficial do TikTok"
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0E1312] px-3 text-xs font-medium text-zinc-200 transition hover:border-emerald-400/25 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={cn(
                      'h-3.5 w-3.5 text-emerald-400',
                      syncing && 'animate-spin'
                    )}
                  />
                  <span>Sincronizar agora</span>
                  {payload?.syncedAtIso && (
                    <span className="hidden border-l border-white/10 pl-1.5 font-mono text-[11px] tabular-nums text-zinc-400 sm:inline">
                      {formatSyncTimePtBr(payload.syncedAtIso)}
                    </span>
                  )}
                </button>
              )}

              {/* Toggle explícito de Modo Demo */}
              <button
                type="button"
                onClick={() => {
                  const next = !demoMode;
                  setDemoMode(next);
                  void loadAnalytics({ nextDemo: next });
                }}
                className={cn(
                  'inline-flex h-8.5 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition cursor-pointer',
                  demoMode
                    ? 'border-purple-400/40 bg-purple-500/20 text-purple-200'
                    : 'border-white/[0.06] bg-[#0E1312] text-zinc-400 hover:border-white/[0.14] hover:text-zinc-200'
                )}
              >
                <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                <span>{demoMode ? 'Sair do modo demo' : 'Modo demo'}</span>
              </button>

              {/* Botão secundário para Estúdio / Novo Corte */}
              <Link
                href="/dashboard"
                className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/12 px-3 text-xs font-medium text-emerald-200 transition hover:border-emerald-400/45 hover:bg-emerald-500/20 hover:text-white"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Novo corte</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Conteúdo Bento Grid */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-4 px-4 py-5 pb-16 lg:px-6">
          {bannerMessage && (
            <div
              className={cn(
                'flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs backdrop-blur-md',
                bannerMessage.kind === 'success'
                  ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-400/25 bg-rose-500/10 text-rose-200'
              )}
            >
              <span>{bannerMessage.text}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Aviso explícito quando estiver no Modo Demo */}
          {payload?.isDemo && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-400/25 bg-purple-500/10 px-4 py-3 text-xs text-purple-100 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-purple-300" />
                <span>
                  <strong>Modo Demonstração Ativo:</strong> todos os números e gráficos abaixo são{' '}
                  <span className="underline">dados ilustrativos</span> para pré-visualização do painel (nunca misturados com sua conta real).
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={reconnectHref}
                  className="rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#6D28D9]"
                >
                  Autorizar conta real TikTok
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setDemoMode(false);
                    void loadAnalytics({ nextDemo: false });
                  }}
                  className="rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white cursor-pointer"
                >
                  Voltar aos dados reais
                </button>
              </div>
            </div>
          )}

          {/* Aviso elegante quando user.info.stats faltar mas video.list estiver autorizado */}
          {!payload?.isDemo &&
            payload?.status === 'ok' &&
            payload.missingScopes.includes('user.info.stats') && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/20 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-100">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    Seus vídeos estão sincronizados, mas a permissão{' '}
                    <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px]">
                      user.info.stats
                    </code>{' '}
                    ainda não foi autorizada para exibir o total de seguidores da conta.
                  </span>
                </div>
                <a
                  href={reconnectHref}
                  className="rounded-lg border border-amber-300/30 bg-amber-400/15 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-400/25"
                >
                  Atualizar permissões
                </a>
              </div>
            )}

          {loading ? (
            <AnalyticsSkeletonGrid />
          ) : !payload ||
            payload.status === 'not_connected' ||
            payload.status === 'missing_scopes' ||
            payload.status === 'error' ? (
            /* Estado elegante de conta não conectada / scopes pendentes / erro */
            <section className="rounded-2xl border border-emerald-400/15 bg-[#0E1312]/90 p-6 sm:p-8 backdrop-blur-md">
              <div className="mx-auto max-w-2xl text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/12 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.2)]">
                  {payload?.status === 'error' ? (
                    <AlertTriangle className="h-5 w-5 text-amber-300" />
                  ) : (
                    <SiTiktok className="h-5 w-5" />
                  )}
                </span>

                <h2 className="mt-4 text-lg font-semibold tracking-tight text-white">
                  {payload?.status === 'not_connected'
                    ? 'Conecte sua conta do TikTok para ver seu desempenho'
                    : payload?.status === 'missing_scopes'
                      ? 'Permissões de leitura de Analytics pendentes no TikTok'
                      : 'Não foi possível consultar a API do TikTok agora'}
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  {payload?.status === 'not_connected'
                    ? 'Acompanhe visualizações, curtidas, taxa de engajamento, evolução por publicação e seus vídeos recordistas diretamente pela TikTok Display API v2.'
                    : payload?.status === 'missing_scopes'
                      ? 'Seu token atual permite publicar vídeos, mas ainda não inclui as permissões de leitura de estatísticas e listagem de vídeos da Display API v2:'
                      : payload?.errorMessage ||
                        'Verifique sua conexão ou tente sincronizar novamente em alguns instantes.'}
                </p>

                {payload && payload.missingScopes.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {payload.missingScopes.map((sc) => (
                      <span
                        key={sc}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/30 bg-purple-500/15 px-2.5 py-1 font-mono text-xs text-purple-200"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-purple-300" />
                        {sc}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={reconnectHref}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-xs font-semibold text-zinc-950 shadow-[0_0_24px_rgba(16,185,129,0.3)] transition hover:bg-emerald-400"
                  >
                    <SiTiktok className="h-3.5 w-3.5" />
                    {payload?.status === 'not_connected'
                      ? 'Conectar conta TikTok'
                      : 'Reconectar TikTok com Analytics'}
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      setDemoMode(true);
                      void loadAnalytics({ nextDemo: true });
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-purple-400/35 bg-purple-500/15 px-4 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 hover:text-white cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-purple-300" />
                    Visualizar modo demo (dados ilustrativos)
                  </button>
                </div>
              </div>
            </section>
          ) : !hasChartData ? (
            /* Estado conectado e autorizado, porém sem vídeos publicados no período */
            <section className="rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-8 text-center backdrop-blur-md">
              <Video className="mx-auto h-8 w-8 text-emerald-400" />
              <h2 className="mt-3 text-base font-semibold text-white">
                Nenhum vídeo encontrado em {activePeriodMeta.badge.toLowerCase()}
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Altere o filtro de período acima para <strong>Tudo</strong> ou publique seu próximo corte 9:16 pelo Estúdio.
              </p>
              <div className="mt-4 flex justify-center gap-2.5">
                {period !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPeriod('all');
                      void loadAnalytics({ nextPeriod: 'all' });
                    }}
                    className="rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
                  >
                    Ver todo o histórico
                  </button>
                )}
                <Link
                  href="/dashboard"
                  className="rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 hover:text-white"
                >
                  Ir para o Estúdio 9:16
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* =========================================================
                  LINHA 1 DO BENTO GRID (~50% | ~28% | ~22%)
                 ========================================================= */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.28fr_0.74fr_0.58fr]">
                {/* BLOCO 1.1: Gráfico Principal de Área/Linha Verde Esmeralda */}
                <section className="flex flex-col justify-between rounded-2xl border border-emerald-400/12 bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-emerald-400/22">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-sm font-semibold tracking-tight text-white">
                        Desempenho dos Vídeos
                      </h2>
                      <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                          {mainMetricToggle === 'views' ? 'Visualizações' : 'Curtidas'}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-0.5 w-3 border-t border-dashed border-emerald-300/70" />
                          {mainMetricToggle === 'views' ? 'Média do período' : 'Interações totais'}
                        </span>
                      </div>
                    </div>

                    {/* Toggle Switch Roxo */}
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-zinc-400">
                        {mainMetricToggle === 'views' ? 'Views' : 'Curtidas'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={mainMetricToggle === 'likes'}
                        aria-label="Alternar métrica principal entre visualizações e curtidas"
                        onClick={() =>
                          setMainMetricToggle((m) => (m === 'views' ? 'likes' : 'views'))
                        }
                        className={cn(
                          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer',
                          mainMetricToggle === 'likes'
                            ? 'bg-[#8B5CF6] shadow-[0_0_12px_rgba(139,92,246,0.5)]'
                            : 'bg-[#7C3AED]/75'
                        )}
                      >
                        <span
                          className={cn(
                            'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                            mainMetricToggle === 'likes' ? 'translate-x-4.5' : 'translate-x-1'
                          )}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={payload.timeline}
                        margin={{ top: 10, right: 10, left: -14, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="emeraldAreaFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10B981" stopOpacity={0.34} />
                            <stop offset="65%" stopColor="#10B981" stopOpacity={0.08} />
                            <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          stroke="rgba(255,255,255,0.045)"
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fill: '#71717a', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={formatPtBrAxis}
                          tick={{ fill: '#71717a', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ stroke: 'rgba(52,211,153,0.25)', strokeWidth: 1 }}
                          content={({ active, payload: tipPayload }) => {
                            if (!active || !tipPayload || tipPayload.length === 0) return null;
                            const pt = tipPayload[0].payload as TikTokAnalyticsPayload['timeline'][number];
                            return (
                              <div className="rounded-xl border border-emerald-400/25 bg-[#090F0E]/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                                <div className="mb-1.5 font-medium text-white">
                                  {pt.fullDateLabel}
                                </div>
                                <div className="space-y-1 font-mono text-[11px] tabular-nums">
                                  <div className="flex items-center justify-between gap-4 text-emerald-300">
                                    <span className="font-sans text-zinc-400">Visualizações:</span>
                                    <span>{pt.views.toLocaleString('pt-BR')}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4 text-purple-300">
                                    <span className="font-sans text-zinc-400">Curtidas:</span>
                                    <span>{pt.likes.toLocaleString('pt-BR')}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4 text-zinc-200">
                                    <span className="font-sans text-zinc-400">Engajamento:</span>
                                    <span>{formatPtBrPercent(pt.engagementRate)}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-1 text-zinc-300">
                                    <span className="font-sans text-zinc-400">Vídeos publicados:</span>
                                    <span>{pt.videosCount}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey={mainMetricToggle === 'views' ? 'views' : 'likes'}
                          stroke="#34D399"
                          strokeWidth={2.5}
                          fill="url(#emeraldAreaFill)"
                          dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                          activeDot={{
                            r: 5,
                            fill: '#34D399',
                            stroke: '#070B0A',
                            strokeWidth: 2
                          }}
                          style={{
                            filter: 'drop-shadow(0 0 8px rgba(16, 185, 129, 0.35))'
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey={
                            mainMetricToggle === 'views'
                              ? 'avgViewsBaseline'
                              : 'interactions'
                          }
                          stroke="#6EE7B7"
                          strokeOpacity={0.55}
                          strokeWidth={1.6}
                          strokeDasharray="5 5"
                          dot={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* BLOCO 1.2: Coluna Central Compacta (Resumo do Período + 2 Mini KPIs) */}
                <div className="flex flex-col gap-4">
                  {/* Card Superior: Resumo do Período */}
                  <section className="flex flex-1 flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-emerald-400/20">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold tracking-tight text-white">
                        Resumo do Período
                      </h2>
                      <span
                        title="Soma das visualizações e taxa de engajamento média dos vídeos publicados na janela selecionada"
                        className="text-zinc-500"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-4 divide-x divide-white/[0.06]">
                      <div>
                        <span className="text-[11px] font-medium text-zinc-400">
                          Visualizações totais
                        </span>
                        <div className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums text-white xl:text-[26px]">
                          {formatPtBrCompact(payload.summary.totalViews)}
                        </div>
                        {payload.summary.comparison.hasComparablePeriod &&
                        payload.summary.comparison.viewsDeltaPct != null ? (
                          <span
                            className={cn(
                              'mt-1 inline-flex items-center font-mono text-[11px] font-medium tabular-nums',
                              payload.summary.comparison.viewsDeltaPct >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            )}
                          >
                            {payload.summary.comparison.viewsDeltaPct >= 0 ? '+' : ''}
                            {payload.summary.comparison.viewsDeltaPct.toLocaleString('pt-BR')}% vs.
                            anterior
                          </span>
                        ) : (
                          <span className="mt-1 block text-[11px] text-zinc-500">
                            Média {formatPtBrCompact(payload.summary.avgViewsPerVideo)}/vídeo
                          </span>
                        )}
                      </div>

                      <div className="pl-4">
                        <span className="text-[11px] font-medium text-zinc-400">
                          Engajamento médio
                        </span>
                        <div className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums text-emerald-300 xl:text-[26px]">
                          {formatPtBrPercent(payload.summary.engagementRate)}
                        </div>
                        {payload.summary.comparison.hasComparablePeriod &&
                        payload.summary.comparison.engagementDeltaPts != null ? (
                          <span
                            className={cn(
                              'mt-1 inline-flex items-center font-mono text-[11px] font-medium tabular-nums',
                              payload.summary.comparison.engagementDeltaPts >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            )}
                          >
                            {payload.summary.comparison.engagementDeltaPts >= 0 ? '+' : ''}
                            {payload.summary.comparison.engagementDeltaPts.toLocaleString('pt-BR')}{' '}
                            p.p.
                          </span>
                        ) : (
                          <span className="mt-1 block text-[11px] text-zinc-500">
                            (likes + coment. + shares)
                          </span>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 2 Mini KPI Cards lado a lado */}
                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-4 backdrop-blur-md transition-colors hover:border-emerald-400/20">
                      <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-300">
                          <Film className="h-3.5 w-3.5" />
                        </span>
                        <span>Vídeos</span>
                      </div>
                      <div className="mt-2.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-white">
                        {payload.summary.analyzedVideosCount.toLocaleString('pt-BR')}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        {payload.accountStats?.videoCount != null ? (
                          <>
                            de{' '}
                            <span className="font-mono tabular-nums text-zinc-300">
                              {payload.accountStats.videoCount.toLocaleString('pt-BR')}
                            </span>{' '}
                            na conta
                          </>
                        ) : (
                          'analisados no período'
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-4 backdrop-blur-md transition-colors hover:border-purple-400/25">
                      <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-purple-500/15 text-purple-300">
                          <Heart className="h-3.5 w-3.5" />
                        </span>
                        <span>Curtidas</span>
                      </div>
                      <div className="mt-2.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-white">
                        {formatPtBrCompact(payload.summary.totalLikes)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        Média{' '}
                        <span className="font-mono tabular-nums text-zinc-300">
                          {formatPtBrCompact(payload.summary.avgLikesPerVideo)}
                        </span>
                        /vídeo
                      </div>
                    </div>
                  </div>
                </div>

                {/* BLOCO 1.3: Gauge Semicircular de Engajamento */}
                <section className="flex flex-col justify-between rounded-2xl border border-emerald-400/12 bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-emerald-400/22">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold tracking-tight text-white">
                      Engajamento
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        setEngagementGoalPct((g) => (g === 10 ? 15 : g === 15 ? 20 : 10))
                      }
                      title="Clique para alternar a meta de referência do arco (10%, 15% ou 20%)"
                      className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-zinc-400 transition hover:border-emerald-400/30 hover:text-emerald-200 cursor-pointer"
                    >
                      Meta {engagementGoalPct}%
                    </button>
                  </div>

                  <div className="relative mx-auto flex h-[175px] w-full max-w-[240px] items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <defs>
                          <linearGradient id="emeraldGaugeGrad" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#059669" />
                            <stop offset="55%" stopColor="#10B981" />
                            <stop offset="100%" stopColor="#6EE7B7" />
                          </linearGradient>
                        </defs>
                        <Pie
                          data={gaugeData}
                          dataKey="value"
                          cx="50%"
                          cy="76%"
                          startAngle={180}
                          endAngle={0}
                          innerRadius="68%"
                          outerRadius="92%"
                          stroke="none"
                          cornerRadius={8}
                          paddingAngle={2}
                        >
                          <Cell fill="url(#emeraldGaugeGrad)" />
                          <Cell fill="rgba(255,255,255,0.06)" />
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>

                    <div className="pointer-events-none absolute inset-x-0 bottom-5 text-center">
                      <div className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-white">
                        {formatPtBrPercent(engRate)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-300/90">
                        Taxa média real
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-zinc-400">
                    <span>Média de interações</span>
                    <span className="font-mono font-semibold tabular-nums text-zinc-100">
                      {formatPtBrCompact(payload.summary.avgInteractionsPerVideo)} / vídeo
                    </span>
                  </div>
                </section>
              </div>

              {/* =========================================================
                  LINHA 2 DO BENTO GRID (~36% | ~34% | ~30%)
                 ========================================================= */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[0.94fr_0.88fr_0.78fr]">
                {/* BLOCO 2.1: Evolução por Publicação (Duas Séries / Eixo Duplo) */}
                <section className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-emerald-400/20">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold tracking-tight text-white">
                        Evolução por Publicação
                      </h2>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-zinc-400">
                        {secondaryMode === 'comments_shares' ? (
                          <>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-emerald-400" />
                              Comentários
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-purple-400" />
                              Compartilhamentos
                            </span>
                          </>
                        ) : secondaryMode === 'views_likes' ? (
                          <>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-emerald-400" />
                              Views/vídeo
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-purple-400" />
                              Likes/vídeo
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Snapshots diários salvos ({payload.snapshots.length})
                          </span>
                        )}
                      </div>
                    </div>

                    <select
                      value={secondaryMode}
                      onChange={(e) =>
                        setSecondaryMode(e.target.value as SecondaryChartMode)
                      }
                      aria-label="Critério do gráfico de evolução"
                      className="h-7.5 rounded-lg border border-white/[0.08] bg-[#131918] px-2.5 text-[11px] font-medium text-zinc-200 outline-none transition hover:border-emerald-400/30 cursor-pointer"
                    >
                      <option value="comments_shares">Comentários × Shares</option>
                      <option value="views_likes">Views × Likes por vídeo</option>
                      <option value="snapshots">Snapshots diários (BD)</option>
                    </select>
                  </div>

                  {secondaryMode === 'snapshots' && payload.snapshots.length < 2 ? (
                    <div className="flex h-[205px] flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] bg-black/20 p-4 text-center">
                      <TrendingUp className="h-6 w-6 text-emerald-400" />
                      <p className="mt-2 text-xs font-medium text-zinc-200">
                        {payload.snapshots.length === 1
                          ? '1º snapshot diário real registrado hoje!'
                          : 'Histórico diário pronto para acumular'}
                      </p>
                      <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-zinc-400">
                        O Viral Radar salva um snapshot real por dia no banco de dados (sem inventar histórico passado). A curva aparecerá a partir do 2º dia sincronizado.
                      </p>
                    </div>
                  ) : (
                    <div className="h-[205px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        {secondaryMode === 'snapshots' ? (
                          <LineChart
                            data={payload.snapshots}
                            margin={{ top: 8, right: 6, left: -14, bottom: 0 }}
                          >
                            <CartesianGrid
                              stroke="rgba(255,255,255,0.045)"
                              strokeDasharray="3 3"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="snapshotDate"
                              tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              yAxisId="left"
                              tickFormatter={formatPtBrAxis}
                              tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#090F0E',
                                borderColor: 'rgba(52,211,153,0.25)',
                                borderRadius: 12,
                                fontSize: 11
                              }}
                            />
                            <Line
                              yAxisId="left"
                              type="monotone"
                              dataKey="followerCount"
                              name="Seguidores"
                              stroke="#34D399"
                              strokeWidth={2.2}
                              dot={{ r: 3, fill: '#34D399' }}
                            />
                            <Line
                              yAxisId="left"
                              type="monotone"
                              dataKey="sampledViews"
                              name="Views acumuladas"
                              stroke="#A78BFA"
                              strokeWidth={1.8}
                              strokeDasharray="4 4"
                              dot={false}
                            />
                          </LineChart>
                        ) : (
                          <LineChart
                            data={payload.perVideoSeries}
                            margin={{ top: 8, right: 6, left: -14, bottom: 0 }}
                          >
                            <CartesianGrid
                              stroke="rgba(255,255,255,0.045)"
                              strokeDasharray="3 3"
                              vertical={false}
                            />
                            <XAxis
                              dataKey="dateLabel"
                              tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              yAxisId="left"
                              tickFormatter={formatPtBrAxis}
                              tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              yAxisId="right"
                              orientation="right"
                              tickFormatter={formatPtBrAxis}
                              tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              content={({ active, payload: tipPayload }) => {
                                if (!active || !tipPayload || tipPayload.length === 0) return null;
                                const v = tipPayload[0].payload as TikTokAnalyticsPayload['perVideoSeries'][number];
                                return (
                                  <div className="max-w-[240px] rounded-xl border border-white/15 bg-[#090F0E]/95 p-3 text-xs shadow-xl backdrop-blur-md">
                                    <div className="line-clamp-2 font-medium text-white">
                                      {v.title}
                                    </div>
                                    <div className="mt-1.5 space-y-0.5 font-mono text-[11px] tabular-nums">
                                      {secondaryMode === 'comments_shares' ? (
                                        <>
                                          <div className="flex justify-between text-emerald-300">
                                            <span className="font-sans text-zinc-400">Comentários:</span>
                                            <span>{v.comments.toLocaleString('pt-BR')}</span>
                                          </div>
                                          <div className="flex justify-between text-purple-300">
                                            <span className="font-sans text-zinc-400">Shares:</span>
                                            <span>{v.shares.toLocaleString('pt-BR')}</span>
                                          </div>
                                        </>
                                      ) : (
                                        <>
                                          <div className="flex justify-between text-emerald-300">
                                            <span className="font-sans text-zinc-400">Views:</span>
                                            <span>{v.views.toLocaleString('pt-BR')}</span>
                                          </div>
                                          <div className="flex justify-between text-purple-300">
                                            <span className="font-sans text-zinc-400">Curtidas:</span>
                                            <span>{v.likes.toLocaleString('pt-BR')}</span>
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              }}
                            />
                            <Line
                              yAxisId="left"
                              type="monotone"
                              dataKey={
                                secondaryMode === 'comments_shares' ? 'comments' : 'views'
                              }
                              stroke="#34D399"
                              strokeWidth={2.2}
                              dot={{ r: 2.5, fill: '#10B981', strokeWidth: 0 }}
                              activeDot={{ r: 4.5, fill: '#34D399' }}
                            />
                            <Line
                              yAxisId="right"
                              type="monotone"
                              dataKey={
                                secondaryMode === 'comments_shares' ? 'shares' : 'likes'
                              }
                              stroke="#A78BFA"
                              strokeWidth={2}
                              strokeDasharray="4 4"
                              dot={false}
                              activeDot={{ r: 4, fill: '#A78BFA' }}
                            />
                          </LineChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>

                {/* BLOCO 2.2: Gráfico de Barras Roxo (Engajamento por Vídeo) */}
                <section className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-purple-400/25">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-purple-400/30 bg-purple-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-purple-200">
                        {activePeriodMeta.label}
                      </span>
                      <h2 className="text-sm font-semibold tracking-tight text-white">
                        Engajamento por Vídeo
                      </h2>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                      % taxa
                    </span>
                  </div>

                  <div className="h-[205px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={payload.perVideoSeries}
                        margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="purpleBarGrad" x1="0" y1="0" x2="0" y2="1">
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
                          dataKey="dateLabel"
                          tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={(v) => `${v}%`}
                          tick={{ fill: '#71717a', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(139,92,246,0.08)' }}
                          content={({ active, payload: tipPayload }) => {
                            if (!active || !tipPayload || tipPayload.length === 0) return null;
                            const v = tipPayload[0].payload as TikTokAnalyticsPayload['perVideoSeries'][number];
                            return (
                              <div className="max-w-[250px] rounded-xl border border-purple-400/30 bg-[#0B0A12]/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                                <div className="line-clamp-2 font-medium text-white">
                                  {v.title}
                                </div>
                                <div className="mt-2 space-y-1 font-mono text-[11px] tabular-nums">
                                  <div className="flex justify-between text-purple-300">
                                    <span className="font-sans text-zinc-400">Taxa de engajamento:</span>
                                    <span>{formatPtBrPercent(v.engagementRate)}</span>
                                  </div>
                                  <div className="flex justify-between text-zinc-200">
                                    <span className="font-sans text-zinc-400">Visualizações:</span>
                                    <span>{v.views.toLocaleString('pt-BR')}</span>
                                  </div>
                                  <div className="flex justify-between text-emerald-300">
                                    <span className="font-sans text-zinc-400">Interações:</span>
                                    <span>{v.interactions.toLocaleString('pt-BR')}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="engagementRate"
                          fill="url(#purpleBarGrad)"
                          radius={[6, 6, 2, 2]}
                          maxBarSize={26}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                {/* BLOCO 2.3: Destaques da Conta (Ranking / Recordes com barras finas) */}
                <section className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-5 backdrop-blur-md transition-colors hover:border-emerald-400/20">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold tracking-tight text-white">
                      Destaques da Conta
                    </h2>
                    <Award className="h-4 w-4 text-emerald-400" />
                  </div>

                  <div className="space-y-3">
                    {[
                      {
                        key: 'mostViewed',
                        label: 'Mais visto',
                        video: payload.highlights.mostViewed,
                        metricText: payload.highlights.mostViewed
                          ? `${formatPtBrCompact(payload.highlights.mostViewed.viewCount)} views`
                          : '—',
                        barPct: 100,
                        barClass: 'from-emerald-400 to-emerald-500'
                      },
                      {
                        key: 'mostLiked',
                        label: 'Mais curtido',
                        video: payload.highlights.mostLiked,
                        metricText: payload.highlights.mostLiked
                          ? `${formatPtBrCompact(payload.highlights.mostLiked.likeCount)} likes`
                          : '—',
                        barPct:
                          payload.highlights.mostLiked && payload.summary.totalLikes > 0
                            ? Math.min(
                                100,
                                Math.max(
                                  24,
                                  Math.round(
                                    (payload.highlights.mostLiked.likeCount /
                                      payload.summary.totalLikes) *
                                      180
                                  )
                                )
                              )
                            : 75,
                        barClass: 'from-purple-400 to-violet-600'
                      },
                      {
                        key: 'mostCommented',
                        label: 'Mais comentado',
                        video: payload.highlights.mostCommented,
                        metricText: payload.highlights.mostCommented
                          ? `${formatPtBrCompact(payload.highlights.mostCommented.commentCount)} coment.`
                          : '—',
                        barPct: 64,
                        barClass: 'from-cyan-400 to-emerald-500'
                      },
                      {
                        key: 'highestEngagement',
                        label: 'Maior engajamento',
                        video: payload.highlights.highestEngagement,
                        metricText: payload.highlights.highestEngagement
                          ? formatPtBrPercent(payload.highlights.highestEngagement.engagementRate)
                          : '—',
                        barPct: payload.highlights.highestEngagement
                          ? Math.min(
                              100,
                              Math.max(
                                28,
                                Math.round(
                                  (payload.highlights.highestEngagement.engagementRate / 25) * 100
                                )
                              )
                            )
                          : 50,
                        barClass: 'from-fuchsia-400 to-purple-600'
                      }
                    ].map((rec) => (
                      <button
                        key={rec.key}
                        type="button"
                        disabled={!rec.video}
                        onClick={() => rec.video && setSelectedVideo(rec.video)}
                        className="group block w-full text-left disabled:cursor-default cursor-pointer"
                      >
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-zinc-400 group-hover:text-zinc-200">
                            {rec.label}
                          </span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-white">
                            {rec.metricText}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-zinc-300 group-hover:text-emerald-300">
                          {rec.video ? rec.video.title : 'Sem registro no período'}
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            style={{ width: `${rec.video ? rec.barPct : 0}%` }}
                            className={cn(
                              'h-full rounded-full bg-gradient-to-r transition-all duration-300',
                              rec.barClass
                            )}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              </div>

              {/* =========================================================
                  LINHA 3 DO BENTO GRID: Galeria Vídeos & Performance
                 ========================================================= */}
              <section className="rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 p-5 backdrop-blur-md">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      Vídeos &amp; Performance
                    </h2>
                    <span className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-xs tabular-nums text-zinc-300">
                      {sortedGalleryVideos.length}
                    </span>
                  </div>

                  {/* Abas de ordenação */}
                  <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.06] bg-[#090D0C] p-1">
                    {(
                      [
                        { id: 'views', label: 'Mais vistos' },
                        { id: 'likes', label: 'Mais curtidos' },
                        { id: 'engagement', label: 'Maior engajamento' },
                        { id: 'recent', label: 'Mais recentes' }
                      ] as const
                    ).map((tab) => {
                      const active = gallerySort === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setGallerySort(tab.id)}
                          className={cn(
                            'rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer',
                            active
                              ? 'bg-[#7C3AED] text-white shadow-sm'
                              : 'text-zinc-400 hover:text-zinc-200'
                          )}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {sortedGalleryVideos.map((vid) => (
                    <article
                      key={vid.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-[#0A0E0D] transition-all hover:border-emerald-400/25"
                    >
                      {/* Thumbnail + Play para TikTok + Badges de Recorde */}
                      <div className="relative aspect-video w-full overflow-hidden bg-[#0D1312]">
                        <ResilientVideoCover src={vid.coverImageUrl} alt={vid.title} />

                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
                        />

                        {/* Badges de recorde no topo */}
                        {vid.badges.length > 0 && (
                          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1 pr-10">
                            {vid.badges.slice(0, 2).map((b) => (
                              <span
                                key={b}
                                className={cn(
                                  'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur-md',
                                  BADGE_META[b].className
                                )}
                              >
                                {BADGE_META[b].label}
                              </span>
                            ))}
                          </div>
                        )}

                        {vid.duration > 0 && (
                          <span className="absolute right-2.5 bottom-2.5 rounded-md border border-white/10 bg-black/60 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-zinc-100 backdrop-blur-md">
                            {formatDurationClock(vid.duration)}
                          </span>
                        )}

                        <span className="absolute bottom-2.5 left-2.5 rounded-md border border-emerald-400/25 bg-black/60 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-300 backdrop-blur-md">
                          {formatPtBrPercent(vid.engagementRate)} eng.
                        </span>

                        {/* Botão Play translúcido abrindo o vídeo no TikTok em nova aba */}
                        <a
                          href={vid.shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir vídeo no TikTok: ${vid.title}`}
                          title="Assistir no TikTok em nova aba"
                          className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/65 text-white shadow-lg backdrop-blur-md transition-transform group-hover:scale-105">
                            <Play className="ml-0.5 h-4 w-4 fill-current" />
                          </span>
                        </a>
                      </div>

                      {/* Corpo + Métricas + Detalhes Rápidos */}
                      <div className="flex flex-1 flex-col justify-between p-3.5">
                        <div>
                          <button
                            type="button"
                            onClick={() => setSelectedVideo(vid)}
                            title={vid.title}
                            className="line-clamp-2 text-left text-[13px] font-medium leading-snug text-zinc-100 transition-colors hover:text-emerald-300 cursor-pointer"
                          >
                            {vid.title}
                          </button>
                        </div>

                        <div className="mt-3 space-y-2.5">
                          <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.05] bg-[#0E1413] px-2 py-1.5 font-mono text-[11px] tabular-nums">
                            <div title="Visualizações" className="flex items-center gap-1 text-zinc-200">
                              <Eye className="h-3 w-3 shrink-0 text-emerald-400" />
                              <span className="truncate">{formatPtBrCompact(vid.viewCount)}</span>
                            </div>
                            <div title="Curtidas" className="flex items-center gap-1 text-zinc-200">
                              <Heart className="h-3 w-3 shrink-0 text-purple-400" />
                              <span className="truncate">{formatPtBrCompact(vid.likeCount)}</span>
                            </div>
                            <div title="Comentários" className="flex items-center gap-1 text-zinc-300">
                              <MessageCircle className="h-3 w-3 shrink-0 text-cyan-400" />
                              <span className="truncate">{formatPtBrCompact(vid.commentCount)}</span>
                            </div>
                            <div title="Compartilhamentos" className="flex items-center gap-1 text-zinc-300">
                              <Share2 className="h-3 w-3 shrink-0 text-fuchsia-400" />
                              <span className="truncate">{formatPtBrCompact(vid.shareCount)}</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-zinc-500">
                            <span className="font-mono tabular-nums">
                              {formatShortDatePtBr(vid.createdAtIso)}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedVideo(vid)}
                                className="font-medium text-emerald-300 transition hover:text-emerald-200 cursor-pointer"
                              >
                                Detalhes
                              </button>
                              <a
                                href={vid.shareUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir no TikTok"
                                className="text-zinc-400 transition hover:text-white"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}
        </main>
      </div>

      {/* Modal de Inspeção Rápida de Métricas do Vídeo */}
      {selectedVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedVideo(null);
          }}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#0D1312] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <SiTiktok className="h-4 w-4 text-emerald-300" />
                <h3 className="text-sm font-semibold text-white">
                  Detalhes de Performance do Vídeo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVideo(null)}
                aria-label="Fechar modal"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex gap-3.5">
                <div className="relative h-24 w-36 shrink-0 overflow-hidden rounded-xl border border-white/10">
                  <ResilientVideoCover
                    src={selectedVideo.coverImageUrl}
                    alt={selectedVideo.title}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap gap-1">
                    {selectedVideo.badges.map((b) => (
                      <span
                        key={b}
                        className={cn(
                          'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                          BADGE_META[b].className
                        )}
                      >
                        {BADGE_META[b].label}
                      </span>
                    ))}
                  </div>
                  <h4 className="mt-1 line-clamp-2 text-sm font-medium text-white">
                    {selectedVideo.title}
                  </h4>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-zinc-400">
                    Publicado em {formatShortDatePtBr(selectedVideo.createdAtIso)} · Duração{' '}
                    {formatDurationClock(selectedVideo.duration)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  {
                    label: 'Visualizações',
                    val: selectedVideo.viewCount.toLocaleString('pt-BR'),
                    color: 'text-white'
                  },
                  {
                    label: 'Taxa de engajamento',
                    val: formatPtBrPercent(selectedVideo.engagementRate),
                    color: 'text-emerald-300'
                  },
                  {
                    label: 'Interações totais',
                    val: selectedVideo.totalInteractions.toLocaleString('pt-BR'),
                    color: 'text-emerald-200'
                  },
                  {
                    label: 'Curtidas',
                    val: selectedVideo.likeCount.toLocaleString('pt-BR'),
                    color: 'text-purple-300'
                  },
                  {
                    label: 'Comentários',
                    val: selectedVideo.commentCount.toLocaleString('pt-BR'),
                    color: 'text-cyan-300'
                  },
                  {
                    label: 'Compartilhamentos',
                    val: selectedVideo.shareCount.toLocaleString('pt-BR'),
                    color: 'text-fuchsia-300'
                  }
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl border border-white/[0.06] bg-[#090D0C] p-3"
                  >
                    <div className="text-[11px] text-zinc-400">{m.label}</div>
                    <div
                      className={cn(
                        'mt-1 font-mono text-base font-semibold tabular-nums',
                        m.color
                      )}
                    >
                      {m.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedVideo(null)}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                >
                  Fechar
                </button>
                <a
                  href={selectedVideo.shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
                >
                  <span>Abrir vídeo no TikTok</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
