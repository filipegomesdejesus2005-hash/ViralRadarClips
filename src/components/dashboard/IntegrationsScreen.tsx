'use client';

import React from 'react';
import { IntegrationsPanel } from './IntegrationsPanel';
import { RadarWorkspaceShell, useRadarWorkspace } from './RadarWorkspaceShell';

export function IntegrationsScreen() {
  const workspace = useRadarWorkspace({
    redirectSearchToClips: true,
    loadClipsFeed: false,
    defaultAutoRefresh: false
  });

  return (
    <RadarWorkspaceShell workspace={workspace}>
      <IntegrationsPanel
        providers={workspace.socialProviders}
        loading={workspace.socialProvidersLoading}
        banner={workspace.integrationBanner}
        onDismissBanner={() => workspace.setIntegrationBanner(null)}
        onRefresh={() => void workspace.fetchSocialProviders()}
        onDisconnected={(provider) => {
          const label =
            provider === 'youtube'
              ? 'YouTube Shorts'
              : provider === 'instagram'
                ? 'Instagram Reels'
                : 'TikTok';
          workspace.setIntegrationBanner({
            kind: 'success',
            message: `Conta ${label} desconectada.`
          });
          void workspace.fetchSocialProviders();
        }}
      />
    </RadarWorkspaceShell>
  );
}
