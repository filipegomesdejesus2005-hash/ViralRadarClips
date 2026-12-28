'use client';

import React, { useMemo } from 'react';
import { DashboardOverviewBento } from './DashboardOverviewBento';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function DashboardOverviewScreen() {
  const workspace = useRadarWorkspace({ redirectSearchToClips: true });

  const filteredClips = useMemo(() => {
    const q = workspace.searchInput.trim().toLowerCase();
    if (!q) return workspace.displayedClips;
    return workspace.displayedClips.filter(
      (clip) =>
        (clip.broadcaster_name || '').toLowerCase().includes(q) ||
        (clip.broadcaster_slug || '').toLowerCase().includes(q) ||
        (clip.title || '').toLowerCase().includes(q)
    );
  }, [workspace.displayedClips, workspace.searchInput]);

  return (
    <RadarWorkspaceShell workspace={workspace}>
      <DashboardOverviewBento
        livestreams={workspace.visibleLivestreams}
        clips={filteredClips}
        days={workspace.days}
        platformFilter={workspace.platformFilter}
        totalTwitchClips={workspace.twitchMonitoredMeta.totalClips}
        totalKickClips={workspace.kickMonitoredMeta.totalClips}
        twitchLoading={workspace.twitchClipsLoading}
        kickLoading={workspace.kickClipsLoading && workspace.kickChannels.length > 0}
        monitoredChannelsCount={workspace.monitoredChannelsTotal}
        followedChannelsCount={workspace.visibleFollowedChannels.length}
        onWatchClip={(id, platform, videoUrl) =>
          workspace.setPlayerClip({ id, platform, videoUrl })
        }
        onOpenEditor9x16={(clip) =>
          workspace.setEditorClip({
            id: clip.id,
            platform: clip.platform,
            title: clip.title,
            videoUrl: clip.video_url
          })
        }
      />
    </RadarWorkspaceShell>
  );
}
