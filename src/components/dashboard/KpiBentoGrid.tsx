'use client';

import React from 'react';
import { Flame, Film, Radio } from 'lucide-react';
import type { ClipItem, LivestreamItem } from '@/types/radar';

interface KpiBentoGridProps {
  livestreams: LivestreamItem[];
  clips: ClipItem[];
}

export function KpiBentoGrid({ livestreams, clips }: KpiBentoGridProps) {
  const onlineStreams = livestreams.filter((s) => s.is_live);
  const twitchOnline = onlineStreams.filter((s) => s.platform === 'twitch').length;
  const kickOnline = onlineStreams.filter((s) => s.platform === 'kick').length;

  const topClip = clips.reduce<ClipItem | null>((best, curr) => {
    if (!best) return curr;
    return (curr.views_per_hour || 0) > (best.views_per_hour || 0) ? curr : best;
  }, null);

  const twitchClipsCount = clips.filter((c) => c.platform === 'twitch').length;
  const kickClipsCount = clips.filter((c) => c.platform === 'kick').length;

  return (
    <section
      aria-label="Métricas do Radar"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* KPI 1: Canais Online Agora */}
      <div className="group relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-purple-500/50">
        <div className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-rose-500/10 blur-2xl" />
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">Canais Online Agora</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400">
            <Radio className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums text-white">
            {onlineStreams.length}
          </span>
          <span className="text-xs text-zinc-500">ao vivo</span>
        </div>
        <div className="mt-2 flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-[#bf94ff]">Twitch: {twitchOnline}</span>
          <span className="text-zinc-700">•</span>
          <span className="text-[#53fc18]">Kick: {kickOnline}</span>
        </div>
      </div>

      {/* KPI 2: Clipe Mais Explosivo */}
      <div className="group relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-purple-500/50">
        <div className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-[#00e676]/10 blur-2xl" />
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">Clipe Mais Explosivo</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#00e676]/25 bg-[#00e676]/10 text-[#00e676]">
            <Flame className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#00e676]">
            {topClip ? Number(topClip.views_per_hour || 0).toLocaleString('pt-BR') : '0'}
          </span>
          <span className="font-mono text-xs text-zinc-400">views/h</span>
        </div>
        <div className="mt-2 truncate text-[11px] text-zinc-400">
          {topClip ? `${topClip.broadcaster_name} — ${topClip.title}` : 'Aguardando clipes no período'}
        </div>
      </div>

      {/* KPI 3: Total de Clipes Monitorados */}
      <div className="group relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#121216] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-purple-500/50">
        <div className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-[#9146ff]/15 blur-2xl" />
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">Total de Clipes Monitorados</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#9146ff]/30 bg-[#9146ff]/15 text-[#bf94ff]">
            <Film className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-mono text-2xl font-bold tabular-nums text-white">
            {clips.length}
          </span>
          <span className="text-xs text-zinc-500">no radar</span>
        </div>
        <div className="mt-2 flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-400">
          <span className="text-[#bf94ff]">Twitch: {twitchClipsCount}</span>
          <span className="text-zinc-700">•</span>
          <span className="text-[#53fc18]">Kick: {kickClipsCount}</span>
        </div>
      </div>
    </section>
  );
}
