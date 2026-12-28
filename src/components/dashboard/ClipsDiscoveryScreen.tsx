'use client';

import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { ClipsGrid } from './ClipsGrid';
import { KpiBentoGrid } from './KpiBentoGrid';
import { StreamerAvatar } from './PlatformVisuals';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function ClipsDiscoveryScreen() {
  const workspace = useRadarWorkspace({ redirectSearchToClips: false });

  return (
    <RadarWorkspaceShell workspace={workspace}>
      <KpiBentoGrid
        livestreams={workspace.visibleLivestreams}
        clips={workspace.displayedClips}
        platformFilter={workspace.platformFilter}
        totalTwitchClips={workspace.twitchMonitoredMeta.totalClips}
        totalKickClips={workspace.kickMonitoredMeta.totalClips}
        twitchLoading={workspace.twitchClipsLoading}
        kickLoading={workspace.kickClipsLoading && workspace.kickChannels.length > 0}
        monitoredChannelsCount={workspace.monitoredChannelsTotal}
        followedChannelsCount={workspace.visibleFollowedChannels.length}
        isChannelSearch={Boolean(workspace.activeSearch)}
        onSelectTopClip={(clip) =>
          workspace.setPlayerClip({
            id: clip.id,
            platform: clip.platform,
            videoUrl: clip.video_url
          })
        }
        onEditTopClip9x16={(clip) =>
          workspace.setEditorClip({
            id: clip.id,
            platform: clip.platform,
            title: clip.title,
            videoUrl: clip.video_url
          })
        }
      />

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
