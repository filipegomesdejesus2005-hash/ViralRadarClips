'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Flame, Radio, Users } from 'lucide-react';
import { formatCompactNumber } from '@/lib/format';
import { LivestreamsGrid } from './LivestreamsGrid';
import { groupLivestreamsForDisplay } from './PlatformVisuals';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function LiveMonitoringScreen() {
  const workspace = useRadarWorkspace({
    redirectSearchToClips: false,
    loadClipsFeed: false,
    defaultAutoRefresh: true
  });

  const liveStats = useMemo(() => {
    const raw = workspace.visibleLivestreams;
    const grouped = groupLivestreamsForDisplay(raw);
    let twitchStreams = 0;
    let kickStreams = 0;
    let twitchViewers = 0;
    let kickViewers = 0;

    for (const st of raw) {
      if (st.platform === 'twitch') {
        twitchStreams += 1;
        twitchViewers += Number(st.viewer_count) || 0;
      } else {
        kickStreams += 1;
        kickViewers += Number(st.viewer_count) || 0;
      }
    }

    const multistreamCount = grouped.filter((g) => g.platforms.length > 1).length;
    const totalStreams = twitchStreams + kickStreams;
    const twitchPct = totalStreams > 0 ? Math.round((twitchStreams / totalStreams) * 100) : 50;

    return {
      uniqueStreamers: grouped.length,
      totalStreams,
      multistreamCount,
      totalViewers: twitchViewers + kickViewers,
      twitchStreams,
      kickStreams,
      twitchPct,
      kickPct: totalStreams > 0 ? Math.max(0, 100 - twitchPct) : 50
    };
  }, [workspace.visibleLivestreams]);

  return (
    <RadarWorkspaceShell workspace={workspace}>
      {/* Cabeçalho dedicado exclusivamente ao monitoramento de transmissões ao vivo */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.06] bg-[#0B1110]/85 px-4 py-3 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500 shadow-[0_0_10px_#f43f5e]" />
            <h1 className="text-sm font-semibold tracking-tight text-white">Monitoramento Ao Vivo</h1>
            <span className="rounded-lg border border-white/[0.08] bg-[#0F1715] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-white">
              {liveStats.uniqueStreamers}
            </span>
          </div>

          <div className="hidden h-4 w-px bg-white/[0.08] sm:block" />

          <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A39F]">
            <span>
              <strong className="font-mono font-semibold tabular-nums text-[#F4F7F6]">
                {liveStats.totalStreams}
              </strong>{' '}
              streams ativas
            </span>
            {liveStats.multistreamCount > 0 && (
              <span className="rounded-md border border-violet-400/25 bg-violet-500/12 px-2 py-0.5 font-mono text-[11px] text-violet-200">
                {liveStats.multistreamCount} multistream
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              <strong className="font-mono font-semibold tabular-nums text-emerald-300">
                {formatCompactNumber(liveStats.totalViewers)}
              </strong>{' '}
              assistindo agora
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Barra proporcional Twitch vs Kick */}
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
            <span className="text-purple-300">T {liveStats.twitchStreams}</span>
            <div className="flex h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.07]">
              <div
                style={{ width: `${liveStats.twitchPct}%` }}
                className="h-full bg-purple-400 transition-all duration-300"
              />
              <div
                style={{ width: `${liveStats.kickPct}%` }}
                className="h-full bg-emerald-400 transition-all duration-300"
              />
            </div>
            <span className="text-emerald-300">K {liveStats.kickStreams}</span>
          </div>

          <Link
            href="/clipes"
            className="inline-flex h-7.5 items-center gap-1.5 rounded-xl border border-violet-400/25 bg-violet-500/12 px-3 text-xs font-medium text-violet-200 transition hover:border-violet-400/40 hover:bg-violet-500/20 hover:text-white"
          >
            <Flame className="h-3.5 w-3.5 text-violet-300" />
            Garimpar Clipes →
          </Link>
        </div>
      </section>

      <LivestreamsGrid
        streams={workspace.visibleLivestreams}
        followedChannels={workspace.visibleFollowedChannels}
        platformFilter={workspace.platformFilter}
        sortBy={workspace.sortBy}
        filterQuery={workspace.searchInput}
        onSelectChannelClips={workspace.openStreamDrawerFromLivestreamGroup}
      />
    </RadarWorkspaceShell>
  );
}
