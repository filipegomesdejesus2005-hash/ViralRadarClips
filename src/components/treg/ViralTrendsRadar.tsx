'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Hash,
  Music,
  RefreshCw,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ViralTrendItem {
  id: string;
  platform: 'tiktok_audio' | 'tiktok_hashtag' | 'youtube_shorts' | 'x';
  title: string;
  subtitle: string;
  metricLabel: string;
  metricValue: string;
  referenceUrl: string;
  hookIdea: string;
  rank: number;
}

interface TrendsApiResponse {
  ok: boolean;
  configured: boolean;
  region?: string;
  niche?: string;
  cached?: boolean;
  updatedAt?: string;
  items?: ViralTrendItem[];
  errorCode?: string;
  error?: string;
  quotaExceeded?: boolean;
}

const NICHES = [
  { value: 'all', label: 'Todos os Nichos' },
  { value: 'games', label: 'Games & Lives' },
  { value: 'news_entertainment', label: 'Entretenimento' },
  { value: 'tech_electronics', label: 'Tech' },
  { value: 'sports_outdoor', label: 'Esportes' }
];

const REGIONS = [
  { value: 'BR', label: 'Brasil (BR)' },
  { value: 'US', label: 'EUA (US)' },
  { value: 'ES', label: 'Espanha (ES)' },
  { value: 'MX', label: 'México (MX)' }
];

const PLATFORM_LABELS: Record<ViralTrendItem['platform'], { label: string; color: string }> = {
  tiktok_audio: {
    label: 'TikTok Áudio',
    color: 'border-pink-500/35 bg-pink-500/15 text-pink-300'
  },
  tiktok_hashtag: {
    label: 'TikTok Tag',
    color: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300'
  },
  youtube_shorts: {
    label: 'YT Shorts',
    color: 'border-rose-500/35 bg-rose-500/15 text-rose-300'
  },
  x: {
    label: 'X Trends',
    color: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-200'
  }
};

export function ViralTrendsRadar({ onQuotaExceeded }: { onQuotaExceeded?: () => void }) {
  const [region, setRegion] = useState('BR');
  const [niche, setNiche] = useState('games');
  const [platformTab, setPlatformTab] = useState<'all' | ViralTrendItem['platform']>('all');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<TrendsApiResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadTrends = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ region, niche });
        if (forceRefresh) params.set('refresh', '1');
        const res = await fetch(`/api/treg/trends?${params.toString()}`);
        const json: TrendsApiResponse = await res.json();
        setData(json);
        if (json.quotaExceeded || json.errorCode === 'QUOTA_EXCEEDED') {
          onQuotaExceeded?.();
        }
      } catch {
        setData({
          ok: false,
          configured: true,
          error: 'Não foi possível carregar as tendências no momento.'
        });
      } finally {
        setLoading(false);
      }
    },
    [region, niche, onQuotaExceeded]
  );

  useEffect(() => {
    loadTrends(false);
  }, [loadTrends]);

  async function handleCopyHook(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const items = (data?.items || []).filter(
    (item) => platformTab === 'all' || item.platform === platformTab
  );

  return (
    <section className="space-y-5">
      {/* Header & Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#121216] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#9146ff]/30 to-pink-500/20 border border-[#9146ff]/35 text-[#bf94ff]">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">
                Radar de Tendências e Áudios Virais
              </h2>
              {data?.cached && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  Cache 1h
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              Áudios em alta no TikTok, YouTube Shorts e X para potencializar seus clipes 9:16
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            aria-label="Região das tendências"
            className="h-9 rounded-lg border border-white/[0.08] bg-[#09090b] px-2.5 text-xs font-medium text-zinc-200 outline-none focus:border-[#9146ff]"
          >
            {REGIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>

          <select
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            aria-label="Nicho das tendências"
            className="h-9 rounded-lg border border-white/[0.08] bg-[#09090b] px-2.5 text-xs font-medium text-zinc-200 outline-none focus:border-[#9146ff]"
          >
            {NICHES.map((n) => (
              <option key={n.value} value={n.value}>
                {n.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadTrends(true)}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 px-3 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Atualizar
          </button>
        </div>
      </div>

      {/* Filtro rápido por plataforma */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'tiktok_audio', label: 'Áudios TikTok' },
            { id: 'tiktok_hashtag', label: 'Hashtags TikTok' },
            { id: 'youtube_shorts', label: 'YouTube Shorts' },
            { id: 'x', label: 'X (Twitter)' }
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPlatformTab(tab.id)}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer',
              platformTab === tab.id
                ? 'border-[#9146ff]/45 bg-[#9146ff]/15 text-white'
                : 'border-white/[0.08] bg-[#121216] text-zinc-400 hover:text-zinc-200'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Estados amigáveis */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-xl border border-white/[0.06] bg-[#121216]"
            />
          ))}
        </div>
      ) : data && !data.ok ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold text-white">
                {data.errorCode === 'QUOTA_EXCEEDED'
                  ? 'Limite diário de consultas atingido'
                  : !data.configured
                    ? 'Radar de Tendências aguardando configuração'
                    : 'Tendências temporariamente indisponíveis'}
              </p>
              <p className="text-xs text-zinc-300 leading-relaxed">{data.error}</p>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-8 text-center text-sm text-zinc-400">
          Nenhuma tendência encontrada para o filtro selecionado.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const meta = PLATFORM_LABELS[item.platform];
            const isCopied = copiedId === item.id;
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121216] p-4 hover:border-[#9146ff]/45 transition"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold',
                        meta.color
                      )}
                    >
                      {item.platform === 'tiktok_audio' ? (
                        <Music className="h-3 w-3" />
                      ) : item.platform === 'tiktok_hashtag' ? (
                        <Hash className="h-3 w-3" />
                      ) : (
                        <Flame className="h-3 w-3" />
                      )}
                      {meta.label}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#53fc18]">
                      {item.metricValue}
                    </span>
                  </div>

                  <div>
                    <h3 className="line-clamp-2 text-sm font-bold text-white">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-zinc-400">{item.subtitle}</p>
                  </div>

                  <div className="rounded-lg border border-white/[0.06] bg-[#09090b] p-2.5">
                    <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#bf94ff]">
                      <Sparkles className="h-3 w-3" />
                      Ideia de Hook (3s)
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-300">{item.hookIdea}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopyHook(item.id, item.hookIdea)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#9146ff]/35 bg-[#9146ff]/15 px-3 py-1.5 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/25 transition cursor-pointer"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#53fc18]" />
                        Hook copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar Hook
                      </>
                    )}
                  </button>
                  <a
                    href={item.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/20 hover:text-white transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
