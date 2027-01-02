'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Flame } from 'lucide-react';
import { ClipsGrid } from './ClipsGrid';
import { StreamerAvatar, groupLivestreamsForDisplay } from './PlatformVisuals';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function ClipsDiscoveryScreen() {
  const workspace = useRadarWorkspace({ redirectSearchToClips: false });

  const liveStreamersCount = useMemo(() => {
    const liveOnly = workspace.visibleLivestreams.filter((st) => st.is_live);
    const grouped = groupLivestreamsForDisplay(liveOnly);
    if (workspace.platformFilter === 'multistream') {
      return grouped.filter((g) => g.platforms.length > 1).length;
    }
    return grouped.length;
  }, [workspace.visibleLivestreams, workspace.platformFilter]);

  const totalClipsCount = workspace.activeSearch
    ? workspace.activeSearch.clips.length
    : workspace.displayedClips.length;

  return (
    <RadarWorkspaceShell workspace={workspace}>
      {/* Barra enxuta focada exclusivamente em Clipes (sem dashboard de gráficos/métricas) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/20 bg-emerald-500/10 text-emerald-300">
            <Flame className="h-3.5 w-3.5" />
          </span>
          <h1 className="text-sm font-semibold tracking-tight text-white">Clipes</h1>
          <span className="rounded-md border border-white/[0.07] bg-[#0F1715] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[#D4DDD9]">
            {totalClipsCount}
          </span>
        </div>

        {liveStreamersCount > 0 && (
          <Link
            href="/ao-vivo"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-[#0B1110]/85 px-2.5 py-1 text-xs font-medium text-[#D4DDD9] transition hover:border-emerald-400/25 hover:text-white"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            <span className="font-mono tabular-nums text-white">{liveStreamersCount}</span>
            <span>ao vivo agora</span>
            <ArrowRight className="h-3 w-3 text-[#94A39F]" />
          </Link>
        )}
      </div>

      {workspace.activeSearch && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#0C1211]/90 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <StreamerAvatar
              src={workspace.activeSearch.streamerAvatar}
              name={workspace.activeSearch.streamerName}
              platform={workspace.activeSearch.platform}
              ringClassName="ring-[#0C1211]"
            />
            <div>
              <h2 className="text-sm font-semibold text-white">
                {workspace.activeSearch.streamerName}
              </h2>
              <p className="text-xs text-[#94A39F]">
                <span className="font-mono font-medium tabular-nums text-[#F4F7F6]">
                  {workspace.activeSearch.clips.length}
                </span>{' '}
                clipes encontrados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              workspace.setActiveSearch(null);
              workspace.setActiveFollowedKey(null);
              workspace.setSearchInput('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0F1715] px-2.5 py-1 text-xs font-medium text-[#F4F7F6] transition hover:border-emerald-400/25 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar aos seguidos
          </button>
        </section>
      )}

      <ClipsGrid
        clips={workspace.displayedClips}
        sortBy={workspace.sortBy}
        isChannelSearch={Boolean(workspace.activeSearch)}
        downloadingIds={workspace.downloadingIds}
        onWatch={(id, platform, videoUrl) => workspace.setPlayerClip({ id, platform, videoUrl })}
        onDownload={workspace.handleDownloadMp4}
        onOpenEditor={(id, platform, videoUrl) => {
          const found = workspace.displayedClips.find((c) => c.id === id);
          workspace.setEditorClip({
            id,
            platform,
            title: found?.title,
            videoUrl: videoUrl || found?.video_url
          });
        }}
        onSendToTikTok={(clip) => workspace.openClipSocialModal('tiktok', clip)}
        onSendToInstagram={(clip) => workspace.openClipSocialModal('instagram_legacy', clip)}
        onSendToYouTube={(clip) => workspace.openClipSocialModal('youtube', clip)}
        showLoadMore={workspace.showLoadMore}
        loadingMore={workspace.loadingMore}
        onLoadMore={workspace.handleLoadMore}
      />
    </RadarWorkspaceShell>
  );
}
