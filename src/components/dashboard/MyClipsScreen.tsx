'use client';

import React from 'react';
import { MyClipsPanel } from './MyClipsPanel';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function MyClipsScreen() {
  const workspace = useRadarWorkspace({
    redirectSearchToClips: true,
    loadClipsFeed: false,
    defaultAutoRefresh: false
  });

  return (
    <RadarWorkspaceShell workspace={workspace}>
      <MyClipsPanel
        downloadingIds={workspace.downloadingIds}
        onWatch={(id, platform, videoUrl) => workspace.setPlayerClip({ id, platform, videoUrl })}
        onDownload={workspace.handleDownloadMp4}
        onOpenEditor={(clip) =>
          workspace.setEditorClip({
            id: clip.id,
            platform: clip.platform,
            title: clip.title,
            videoUrl: clip.video_url
          })
        }
        onSendToTikTok={(clip) => workspace.openClipSocialModal('tiktok', clip)}
        onSendToInstagram={(clip) => workspace.openClipSocialModal('instagram_legacy', clip)}
        onSendToYouTube={(clip) => workspace.openClipSocialModal('youtube', clip)}
      />
    </RadarWorkspaceShell>
  );
}
