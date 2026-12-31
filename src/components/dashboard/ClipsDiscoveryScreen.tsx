'use client';

import React, { useMemo } from 'react';
import { ArrowLeft, Flame, Smartphone, Zap } from 'lucide-react';
import { formatCompactNumber } from '@/lib/format';
import { ClipsGrid } from './ClipsGrid';
import { PlatformSemanticPill, ResilientThumbnail, StreamerAvatar } from './PlatformVisuals';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function ClipsDiscoveryScreen() {
  const workspace = useRadarWorkspace({ redirectSearchToClips: false });

  const topExplosiveClip = useMemo(() => {
    const list = workspace.displayedClips;
    if (list.length === 0) return null;
    return list.reduce((best, curr) => {
      const bVel = best.views_per_hour || 0;
      const cVel = curr.views_per_hour || 0;
      if (cVel !== bVel) return cVel > bVel ? curr : best;
      return (curr.view_count || 0) > (best.view_count || 0) ? curr : best;
    }, list[0]);
  }, [workspace.displayedClips]);

  const twTotal = workspace.twitchMonitoredMeta.totalClips;
  const kkTotal = workspace.kickMonitoredMeta.totalClips;
  const sumTotal = twTotal + kkTotal;
  const twPct = sumTotal > 0 ? Math.round((twTotal / sumTotal) * 100) : 50;

  return (
    <RadarWorkspaceShell workspace={workspace}>
      {/* Cabeçalho dedicado à Descoberta & Garimpo de Clipes */}
      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-white/[0.06] bg-[#0B1110]/85 p-3.5 backdrop-blur-xl lg:grid-cols-[1fr_auto]">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/12 text-emerald-300">
              <Flame className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-white">
                  Descoberta de Clipes
                </h1>
                <span className="rounded-md border border-white/[0.07] bg-[#0F1715] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-300">
                  {workspace.activeSearch
                    ? workspace.activeSearch.clips.length
                    : sumTotal || workspace.displayedClips.length}
                </span>
              </div>
              <p className="text-[11px] text-[#94A39F]">
                {workspace.monitoredChannelsTotal} canais com clipes de{' '}
                {workspace.visibleFollowedChannels.length} seguidos
              </p>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-white/[0.07] sm:block" />

          <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-purple-300">Twitch {twTotal}</span>
            <div className="flex h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.07]">
              <div
                style={{ width: `${twPct}%` }}
                className="h-full bg-purple-400 transition-all duration-300"
              />
              <div
                style={{ width: `${Math.max(0, 100 - twPct)}%` }}
                className="h-full bg-emerald-400 transition-all duration-300"
              />
            </div>
            <span className="text-emerald-300">
              Kick {workspace.kickClipsLoading && kkTotal === 0 ? '...' : kkTotal}
            </span>
          </div>
        </div>

        {/* Destaque clicável do Clipe Mais Explosivo do momento */}
        {topExplosiveClip && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/20 bg-[#0E1614]/90 px-3 py-2">
            <button
              type="button"
              onClick={() =>
                workspace.setPlayerClip({
                  id: topExplosiveClip.id,
                  platform: topExplosiveClip.platform,
                  videoUrl: topExplosiveClip.video_url
                })
              }
              className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="relative h-9 w-15 shrink-0 overflow-hidden rounded-lg border border-white/10">
                <ResilientThumbnail
                  src={topExplosiveClip.thumbnail_url}
                  alt={topExplosiveClip.title}
                  fallbackAvatar={topExplosiveClip.broadcaster_avatar}
                  kind="clip"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-emerald-300">
                    <Zap className="h-2.5 w-2.5" />
                    {formatCompactNumber(topExplosiveClip.views_per_hour)}/h
                  </span>
                  <PlatformSemanticPill platform={topExplosiveClip.platform} compact />
                  <span className="truncate text-xs font-semibold text-white">
                    {topExplosiveClip.broadcaster_name}
                  </span>
                </div>
                <p className="mt-0.5 max-w-[230px] truncate text-[11px] text-[#94A39F]">
                  {topExplosiveClip.title}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                workspace.setEditorClip({
                  id: topExplosiveClip.id,
                  platform: topExplosiveClip.platform,
                  title: topExplosiveClip.title,
                  videoUrl: topExplosiveClip.video_url
                })
              }
              className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg border border-violet-400/30 bg-[#7C3AED]/25 px-2.5 text-xs font-semibold text-violet-100 transition hover:bg-[#7C3AED] hover:text-white cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
              9:16
            </button>
          </div>
        )}
      </section>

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
                clipes no período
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
            Voltar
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
