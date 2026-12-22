'use client';

import React from 'react';
import { ArrowUpRight, Flame, Film, Radio } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ClipItem, LivestreamItem } from '@/types/radar';

interface KpiBentoGridProps {
  livestreams: LivestreamItem[];
  clips: ClipItem[];
  onSelectTopClip?: (clip: ClipItem) => void;
}

export function KpiBentoGrid({
  livestreams,
  clips,
  onSelectTopClip
}: KpiBentoGridProps) {
  const onlineStreams = livestreams.filter((s) => s.is_live);
  const twitchOnline = onlineStreams.filter((s) => s.platform === 'twitch').length;
  const kickOnline = onlineStreams.filter((s) => s.platform === 'kick').length;

  const topClip = clips.reduce<ClipItem | null>((best, curr) => {
    if (!best) return curr;
    return (curr.views_per_hour || 0) > (best.views_per_hour || 0) ? curr : best;
  }, null);

  const twitchClipsCount = clips.filter((c) => c.platform === 'twitch').length;
  const kickClipsCount = clips.filter((c) => c.platform === 'kick').length;
  const isTopClipClickable = Boolean(topClip && onSelectTopClip);

  return (
    <section
      aria-label="Métricas do Radar"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* KPI 1: Canais Online Agora (brilho ambiente vermelho/rosa) */}
      <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#111319]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-500/35">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(244,63,94,0.09)_0%,transparent_58%)]"
        />
        <div className="relative flex items-center justify-between">
          <span className="text-xs font-medium tracking-wide text-zinc-400">
            Canais Online Agora
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.15)]">
            <Radio className="h-4 w-4" />
          </span>
        </div>
        <div className="relative mt-3 flex items-baseline gap-2.5">
          <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
            {onlineStreams.length}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
            {onlineStreams.length > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
            )}
            ao vivo
          </span>
        </div>
        <div className="relative mt-3 flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-violet-300">Twitch: {twitchOnline}</span>
          <span className="text-zinc-700">•</span>
          <span className="text-emerald-400">Kick: {kickOnline}</span>
        </div>
      </div>

      {/* KPI 2: Clipe Mais Explosivo (Destaque Principal + Clicável + Borda Gradiente Verde/Roxo) */}
      <div
        role={isTopClipClickable ? 'button' : undefined}
        tabIndex={isTopClipClickable ? 0 : undefined}
        onClick={() => {
          if (topClip && onSelectTopClip) onSelectTopClip(topClip);
        }}
        onKeyDown={(e) => {
          if (
            topClip &&
            onSelectTopClip &&
            (e.key === 'Enter' || e.key === ' ')
          ) {
            e.preventDefault();
            onSelectTopClip(topClip);
          }
        }}
        title={
          topClip
            ? `Assistir clipe mais explosivo: ${topClip.broadcaster_name} — ${topClip.title}`
            : undefined
        }
        className={cn(
          'group relative rounded-2xl bg-gradient-to-br from-emerald-500/35 via-white/10 to-violet-500/35 p-px transition-all duration-200',
          isTopClipClickable &&
            'cursor-pointer hover:-translate-y-0.5 hover:from-emerald-400/75 hover:via-emerald-500/30 hover:to-violet-500/75 hover:shadow-[0_14px_34px_-12px_rgba(16,185,129,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60'
        )}
      >
        <div className="relative h-full overflow-hidden rounded-[15px] bg-[#111319]/95 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(16,185,129,0.10)_0%,rgba(139,92,246,0.05)_42%,transparent_68%)]"
          />
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium tracking-wide text-zinc-300">
                Clipe Mais Explosivo
              </span>
              {topClip && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                  Top #1
                </span>
              )}
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.18)]">
              <Flame className="h-4 w-4" />
            </span>
          </div>

          <div className="relative mt-3 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-emerald-400">
                {topClip
                  ? Number(topClip.views_per_hour || 0).toLocaleString('pt-BR')
                  : '0'}
              </span>
              <span className="font-mono text-xs text-zinc-400">views/h</span>
            </div>

            {isTopClipClickable && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-300/80 opacity-80 transition group-hover:translate-x-0.5 group-hover:text-emerald-300 group-hover:opacity-100">
                Assistir
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          <div className="relative mt-3 truncate text-xs text-zinc-400 group-hover:text-zinc-200 transition-colors">
            {topClip
              ? `${topClip.broadcaster_name} — ${topClip.title}`
              : 'Aguardando clipes no período'}
          </div>
        </div>
      </div>

      {/* KPI 3: Total de Clipes Monitorados (brilho ambiente roxo) */}
      <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#111319]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-500/40">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(139,92,246,0.10)_0%,transparent_58%)]"
        />
        <div className="relative flex items-center justify-between">
          <span className="text-xs font-medium tracking-wide text-zinc-400">
            Total de Clipes Monitorados
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/12 text-violet-300 shadow-[0_0_16px_rgba(139,92,246,0.18)]">
            <Film className="h-4 w-4" />
          </span>
        </div>
        <div className="relative mt-3 flex items-baseline gap-2">
          <span className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
            {clips.length}
          </span>
          <span className="text-xs font-medium text-zinc-400">no radar</span>
        </div>
        <div className="relative mt-3 flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-violet-300">Twitch: {twitchClipsCount}</span>
          <span className="text-zinc-700">•</span>
          <span className="text-emerald-400">Kick: {kickClipsCount}</span>
        </div>
      </div>
    </section>
  );
}
