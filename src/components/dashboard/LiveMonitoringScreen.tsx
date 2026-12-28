'use client';

import React from 'react';
import { KpiBentoGrid } from './KpiBentoGrid';
import { LivestreamsGrid } from './LivestreamsGrid';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function LiveMonitoringScreen() {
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
