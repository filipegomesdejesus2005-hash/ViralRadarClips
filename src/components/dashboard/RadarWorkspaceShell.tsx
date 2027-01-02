'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import type {
  AuthStatus,
  ClipItem,
  FollowedChannel,
  KickSessionState,
  LivestreamItem,
  Platform,
  PlatformFilter,
  SortMode
} from '@/types/radar';
import { DashboardSidebar } from './DashboardSidebar';
import { DashboardTopbar } from './DashboardTopbar';
import {
  groupFollowedChannelsForDisplay,
  type GroupedFollowedChannel,
  type GroupedLivestreamItem
} from './PlatformVisuals';
import {
  StreamClipsDrawer,
  type StreamClipsDrawerTarget
} from './StreamClipsDrawer';
import { PlayerModal } from './PlayerModal';
import { VerticalEditorModal } from './VerticalEditorModal';
import { InstagramPublishModal } from './InstagramPublishModal';
import {
  PublishQueueDock,
  type BackgroundUploadItem
} from './PublishQueueDock';
import { SocialPublishModal } from './SocialPublishModal';
import { KickFollowsSyncModal } from './KickFollowsSyncModal';
import type { ProviderConfigStatus, SocialProvider } from '@/lib/integrations/types';

export interface ActiveChannelSearchState {
  username: string;
  platform: Platform;
  streamerName: string;
  streamerAvatar: string;
  clips: ClipItem[];
  nextCursor: string | null;
}

export function parseChannelSearchInput(raw: string): {
  slug: string;
  forcedPlatform: Platform | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { slug: '', forcedPlatform: null };

  const kickMatch = /kick\.com\/([a-zA-Z0-9_-]+)/i.exec(trimmed);
  if (kickMatch) {
    return { slug: kickMatch[1].toLowerCase(), forcedPlatform: 'kick' };
  }
  const twitchMatch = /twitch\.tv\/([a-zA-Z0-9_]+)/i.exec(trimmed);
  if (twitchMatch) {
    return { slug: twitchMatch[1].toLowerCase(), forcedPlatform: 'twitch' };
  }
  return { slug: trimmed.replace(/^@/, ''), forcedPlatform: null };
}

export function sortClipsList(clips: ClipItem[], sortBy: SortMode): ClipItem[] {
  const copy = [...clips];
  if (sortBy === 'az') {
    copy.sort((a, b) =>
      (a.broadcaster_name || a.title || '').localeCompare(
        b.broadcaster_name || b.title || '',
        'pt-BR'
      )
    );
  } else if (sortBy === 'date') {
    copy.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  } else if (sortBy === 'views') {
    copy.sort((a, b) => {
      if ((b.view_count || 0) !== (a.view_count || 0)) {
        return (b.view_count || 0) - (a.view_count || 0);
      }
      return (b.likes_count || 0) - (a.likes_count || 0);
    });
  } else {
    copy.sort((a, b) => {
      const vphDiff = (b.views_per_hour || 0) - (a.views_per_hour || 0);
      if (vphDiff !== 0) return vphDiff;
      if ((b.view_count || 0) !== (a.view_count || 0)) {
        return (b.view_count || 0) - (a.view_count || 0);
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }
  return copy;
}

export function useRadarWorkspace(
  options: {
    redirectSearchToClips?: boolean;
    loadClipsFeed?: boolean;
    defaultAutoRefresh?: boolean;
  } = {}
) {
  const {
    redirectSearchToClips = false,
    loadClipsFeed = true,
    defaultAutoRefresh = true
  } = options;
  const router = useRouter();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [days, setDays] = useState('7');
  const [sortBy, setSortBy] = useState<SortMode>('velocity');
  const [autoRefresh, setAutoRefresh] = useState(defaultAutoRefresh);
  const [autoRefreshCountdown, setAutoRefreshCountdown] = useState(30);
  const [isSyncing, setIsSyncing] = useState(false);
  const [twitchClipsLoading, setTwitchClipsLoading] = useState(false);
  const [kickClipsLoading, setKickClipsLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState('');
  const [drawerTarget, setDrawerTarget] = useState<StreamClipsDrawerTarget | null>(null);

  const [twitchToken, setTwitchToken] = useState<string | null>(null);
  const [twitchUser, setTwitchUser] = useState<{
    display_name: string;
    profile_image_url: string;
  } | null>(null);
  const [kickSession, setKickSession] = useState<KickSessionState>({
    configured: false,
    authenticated: false,
    expired: false,
    user: null
  });

  const [twitchChannels, setTwitchChannels] = useState<FollowedChannel[]>([]);
  const [kickChannels, setKickChannels] = useState<FollowedChannel[]>([]);
  const [twitchLivestreams, setTwitchLivestreams] = useState<LivestreamItem[]>([]);
  const [kickLivestreams, setKickLivestreams] = useState<LivestreamItem[]>([]);
  const [twitchClips, setTwitchClips] = useState<ClipItem[]>([]);
  const [kickClips, setKickClips] = useState<ClipItem[]>([]);
  const [kickNextCursor, setKickNextCursor] = useState<string | null>(null);
  const [twitchMonitoredMeta, setTwitchMonitoredMeta] = useState<{
    totalClips: number;
    monitoredChannels: number;
  }>({ totalClips: 0, monitoredChannels: 0 });
  const [kickMonitoredMeta, setKickMonitoredMeta] = useState<{
    totalClips: number;
    monitoredChannels: number;
  }>({ totalClips: 0, monitoredChannels: 0 });

  const [activeSearch, setActiveSearch] = useState<ActiveChannelSearchState | null>(null);
  const [activeFollowedKey, setActiveFollowedKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [kickFollowInput, setKickFollowInput] = useState('');
  const [kickFollowLoading, setKickFollowLoading] = useState(false);
  const [kickSyncModalOpen, setKickSyncModalOpen] = useState(false);
  const [kickWebAutoSync, setKickWebAutoSync] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});

  const [playerClip, setPlayerClip] = useState<{
    id: string;
    platform: Platform;
    videoUrl?: string;
  } | null>(null);
  const [editorClip, setEditorClip] = useState<{
    id: string;
    platform: Platform;
    title?: string;
    videoUrl?: string;
  } | null>(null);
  const [instagramClip, setInstagramClip] = useState<{
    title: string;
    videoUrl: string;
    previewUrl: string;
    durationSeconds: number | null;
  } | null>(null);

  const [socialProviders, setSocialProviders] = useState<ProviderConfigStatus[]>([]);
  const [socialProvidersLoading, setSocialProvidersLoading] = useState(false);
  const [integrationBanner, setIntegrationBanner] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [socialPublishClip, setSocialPublishClip] = useState<{
    provider: SocialProvider;
    title: string;
    videoUrl: string;
    previewUrl: string;
    durationSeconds: number | null;
  } | null>(null);
  const [uploadQueue, setUploadQueue] = useState<BackgroundUploadItem[]>([]);

  const enqueueUpload = useCallback((item: BackgroundUploadItem) => {
    setUploadQueue((prev) => [item, ...prev].slice(0, 20));
  }, []);

  const updateUpload = useCallback(
    (id: string, patch: Partial<BackgroundUploadItem>) => {
      setUploadQueue((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const dismissUpload = useCallback((id: string) => {
    setUploadQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearFinishedUploads = useCallback(() => {
    setUploadQueue((prev) =>
      prev.filter((item) => item.status === 'staging' || item.status === 'publishing')
    );
  }, []);

  const editorOpenRef = useRef(false);
  useEffect(() => {
    editorOpenRef.current = Boolean(editorClip);
  }, [editorClip]);

  const drawerOpenRef = useRef(false);
  useEffect(() => {
    drawerOpenRef.current = Boolean(drawerTarget);
  }, [drawerTarget]);

  function updateSyncTime() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setLastUpdated(`${hh}:${mm}`);
  }

  const fetchSocialProviders = useCallback(async () => {
    setSocialProvidersLoading(true);
    try {
      const res = await fetch('/api/integrations/accounts');
      if (!res.ok) return;
      const data = (await res.json()) as { providers?: ProviderConfigStatus[] };
      if (Array.isArray(data.providers)) {
        setSocialProviders(data.providers);
      }
    } catch {
      // silent fallback
    } finally {
      setSocialProvidersLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSocialProviders();
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    const connected = params.get('connected');
    const integrationError = params.get('integration_error');

    // Redireciona parâmetros legados (?tab=... ou callbacks OAuth ?connected=...) para suas rotas independentes
    if (tab === 'live' && !window.location.pathname.startsWith('/ao-vivo')) {
      router.replace('/ao-vivo');
      return;
    }
    if (tab === 'clips' && !window.location.pathname.startsWith('/clipes')) {
      router.replace('/clipes');
      return;
    }
    if (tab === 'my-clips' && !window.location.pathname.startsWith('/meus-clipes')) {
      router.replace('/meus-clipes');
      return;
    }
    if (
      (tab === 'integrations' || connected || integrationError) &&
      !window.location.pathname.startsWith('/integracoes')
    ) {
      const forwardParams = new URLSearchParams();
      if (connected) forwardParams.set('connected', connected);
      if (integrationError) forwardParams.set('integration_error', integrationError);
      const qs = forwardParams.toString();
      router.replace(`/integracoes${qs ? `?${qs}` : ''}`);
      return;
    }

    if (connected) {
      const label =
        connected === 'youtube'
          ? 'YouTube Shorts'
          : connected === 'instagram'
            ? 'Instagram Reels'
            : 'TikTok';
      setIntegrationBanner({
        kind: 'success',
        message: `Conta ${label} conectada com sucesso! Agora você já pode publicar clipes diretamente.`
      });
    } else if (integrationError) {
      setIntegrationBanner({
        kind: 'error',
        message: integrationError
      });
    }

    if (tab || connected || integrationError) {
      params.delete('tab');
      params.delete('connected');
      params.delete('integration_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [fetchSocialProviders, router]);

  const fetchKickSession = useCallback(async () => {
    try {
      const res = await fetch('/api/kick/session');
      const data: KickSessionState = await res.json();
      setKickSession(data);
      if (data.expired) {
        setStatusMessage('⚠️ Sessão da Kick expirada. Conecte novamente na barra lateral.');
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchKickFollows = useCallback(async () => {
    try {
      const res = await fetch('/api/kick/follows');
      if (!res.ok) return [];
      const data = await res.json();
      const list = data.channels || [];
      setKickChannels(list);
      setKickWebAutoSync(Boolean(data.webAutoSyncConnected));
      return list;
    } catch {
      return [];
    }
  }, []);

  const fetchKickLivestreams = useCallback(async () => {
    try {
      const res = await fetch('/api/kick/livestreams?limit=12&followed_only=1');
      if (!res.ok) return;
      const data = await res.json();
      const followedOnlyStreams = (data.livestreams || []).filter(
        (st: LivestreamItem) => Boolean(st.is_followed)
      );
      setKickLivestreams(followedOnlyStreams);
    } catch {
      // ignore
    }
  }, []);

  const fetchKickFeed = useCallback(
    async (
      cursor: string | null = null,
      append = false,
      targetDays = days,
      targetSort = sortBy
    ) => {
      const apiSort = targetSort === 'az' ? 'velocity' : targetSort;
      const params = new URLSearchParams({ days: targetDays, sort: apiSort, scope: 'followed' });
      if (cursor) params.set('cursor', cursor);

      const res = await fetch(`/api/kick/feed?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao carregar clipes da Kick.');
      }
      const data = await res.json();
      setKickNextCursor(data.nextCursor || null);

      const followedClips: ClipItem[] = (data.clips || []).filter((c: ClipItem) =>
        Boolean(c.is_followed)
      );
      const serverFollowedTotal = Number(
        data.followedClipsCount ?? data.totalClipsCount ?? followedClips.length
      );
      const serverMonitoredChannels = Number(data.monitoredChannelsCount ?? 0);
      const pendingColdChannels = Number(data.pendingColdChannelsCount ?? 0);

      if (append) {
        setKickClips((prev) => {
          const seen = new Set(prev.map((c) => c.id));
          const merged = [...prev];
          for (const clip of followedClips) {
            if (!seen.has(clip.id)) {
              merged.push(clip);
              seen.add(clip.id);
            }
          }
          setKickMonitoredMeta((meta) => ({
            totalClips: Math.max(meta.totalClips, merged.length, serverFollowedTotal),
            monitoredChannels: Math.max(meta.monitoredChannels, serverMonitoredChannels)
          }));
          return merged;
        });
      } else {
        setKickClips(followedClips);
        setKickMonitoredMeta({
          totalClips: Math.max(followedClips.length, serverFollowedTotal),
          monitoredChannels: serverMonitoredChannels
        });
      }

      return {
        clipsCount: followedClips.length,
        pendingColdChannels
      };
    },
    [days, sortBy]
  );

  const fetchTwitchFollowed = useCallback(
    async (tokenOverride?: string | null, targetDays = days, targetSort = sortBy) => {
      const activeToken = tokenOverride !== undefined ? tokenOverride : twitchToken;

      try {
        const headers: Record<string, string> = {};
        if (activeToken && activeToken !== 'cookie') {
          headers.Authorization = `Bearer ${activeToken}`;
        }
        const apiSort = targetSort === 'az' ? 'velocity' : targetSort;
        const clipsParam = loadClipsFeed ? '' : '&include_clips=0';
        const res = await fetch(
          `/api/followed-feed?days=${targetDays}&sort=${apiSort}${clipsParam}`,
          {
            headers
          }
        );
        if (res.status === 401) {
          localStorage.removeItem('twitch_user_token');
          setTwitchToken(null);
          setTwitchUser(null);
          setTwitchChannels([]);
          setTwitchLivestreams([]);
          setTwitchClips([]);
          setTwitchMonitoredMeta({ totalClips: 0, monitoredChannels: 0 });
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Erro ao carregar seguidos da Twitch');
        }
        const incomingClips: ClipItem[] = data.clips || [];
        setTwitchUser(data.user);
        setTwitchChannels(data.channels || []);
        setTwitchLivestreams(data.livestreams || []);
        setTwitchClips(incomingClips);
        setTwitchMonitoredMeta({
          totalClips: Math.max(
            incomingClips.length,
            Number(data.totalClipsCount ?? incomingClips.length)
          ),
          monitoredChannels: Number(data.monitoredChannelsCount ?? (data.channels || []).length)
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('expirada')) {
          localStorage.removeItem('twitch_user_token');
          setTwitchToken(null);
          setTwitchUser(null);
          setStatusMessage(`❌ ${msg}`);
        }
      }
    },
    [twitchToken, days, sortBy, loadClipsFeed]
  );

  const loadUnifiedFeed = useCallback(
    async (
      silent = false,
      tokenOverride?: string | null,
      targetDays = days,
      targetSort = sortBy
    ) => {
      setIsSyncing(true);
      setTwitchClipsLoading(loadClipsFeed);
      setKickClipsLoading(loadClipsFeed);
      try {
        const twitchPromise = fetchTwitchFollowed(tokenOverride, targetDays, targetSort).finally(
          () => setTwitchClipsLoading(false)
        );
        const kickFeedPromise = loadClipsFeed
          ? fetchKickFeed(null, false, targetDays, targetSort)
              .then((kickRes) => {
                if (kickRes && kickRes.clipsCount === 0 && kickRes.pendingColdChannels > 0) {
                  setTimeout(() => {
                    setKickClipsLoading(true);
                    void fetchKickFeed(null, false, targetDays, targetSort)
                      .catch(() => {})
                      .finally(() => setKickClipsLoading(false));
                  }, 1200);
                }
              })
              .catch(() => {})
              .finally(() => setKickClipsLoading(false))
          : Promise.resolve();

        await Promise.all([
          fetchKickSession(),
          fetchKickFollows(),
          fetchKickLivestreams(),
          twitchPromise,
          kickFeedPromise
        ]);
        updateSyncTime();
        setAutoRefreshCountdown(30);
      } catch (err) {
        if (!silent) {
          setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro ao carregar feed'}`);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [
      fetchKickSession,
      fetchKickFollows,
      fetchKickLivestreams,
      fetchTwitchFollowed,
      fetchKickFeed,
      loadClipsFeed,
      days,
      sortBy
    ]
  );

  const runChannelSearch = useCallback(
    async (
      rawUsername: string,
      platform: Platform | 'both',
      opts: {
        silent?: boolean;
        cursor?: string | null;
        append?: boolean;
        targetDays?: string;
        targetSort?: SortMode;
      } = {}
    ) => {
      const {
        silent = false,
        cursor = null,
        append = false,
        targetDays = days,
        targetSort = sortBy
      } = opts;

      const parsed = parseChannelSearchInput(rawUsername);
      const username = parsed.slug;
      if (!username) return;
      const effectiveMode: Platform | 'both' = parsed.forcedPlatform || platform;

      const fetchSinglePlatform = async (p: Platform) => {
        const apiSort = targetSort === 'az' ? 'velocity' : targetSort;
        const params = new URLSearchParams({
          days: targetDays,
          sort: apiSort,
          platform: p
        });
        if (cursor) params.set('cursor', cursor);
        const res = await fetch(`/api/clips/${encodeURIComponent(username)}?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data, platform: p };
      };

      if (effectiveMode === 'both' && !append) {
        setIsSyncing(true);
        try {
          const [twRes, kkRes] = await Promise.all([
            fetchSinglePlatform('twitch').catch(() => null),
            fetchSinglePlatform('kick').catch(() => null)
          ]);

          const twClips: ClipItem[] = twRes?.ok ? twRes.data.clips || [] : [];
          const kkClips: ClipItem[] = kkRes?.ok ? kkRes.data.clips || [] : [];

          if (!twRes?.ok && !kkRes?.ok) {
            throw new Error(
              kkRes?.data?.error ||
                twRes?.data?.error ||
                'Streamer não encontrado na Twitch nem na Kick.'
            );
          }

          const mergedClips = sortClipsList([...twClips, ...kkClips], targetSort);
          const primaryPlatform: Platform =
            kkClips.length > 0 && twClips.length === 0
              ? 'kick'
              : !twRes?.ok && kkRes?.ok
                ? 'kick'
                : 'twitch';

          const streamerLabel =
            twClips.length > 0 && kkClips.length > 0
              ? `${kkRes?.data?.streamer?.display_name || twRes?.data?.streamer?.display_name || username} (Twitch + Kick)`
              : primaryPlatform === 'kick'
                ? `${kkRes?.data?.streamer?.display_name || username} (Kick)`
                : `${twRes?.data?.streamer?.display_name || username} (Twitch)`;

          const streamerAvatar =
            primaryPlatform === 'kick'
              ? kkRes?.data?.streamer?.profile_image_url ||
                twRes?.data?.streamer?.profile_image_url ||
                ''
              : twRes?.data?.streamer?.profile_image_url ||
                kkRes?.data?.streamer?.profile_image_url ||
                '';

          setActiveSearch({
            username,
            platform: primaryPlatform,
            streamerName: streamerLabel,
            streamerAvatar,
            clips: mergedClips,
            nextCursor: kkRes?.ok ? kkRes.data.nextCursor || null : null
          });
          updateSyncTime();
        } catch (err) {
          if (!silent) {
            setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro na busca'}`);
          }
        } finally {
          setIsSyncing(false);
        }
        return;
      }

      const singlePlatform: Platform = effectiveMode === 'both' ? 'kick' : effectiveMode;
      const label = singlePlatform === 'kick' ? 'Kick' : 'Twitch';
      setIsSyncing(true);
      try {
        const result = await fetchSinglePlatform(singlePlatform);
        if (!result.ok) {
          throw new Error(result.data?.error || 'Erro ao buscar clipes');
        }

        setActiveSearch((prev) => {
          const incoming: ClipItem[] = result.data.clips || [];
          let finalClips = incoming;
          if (append && prev) {
            const seen = new Set(prev.clips.map((c) => c.id));
            finalClips = [...prev.clips, ...incoming.filter((c) => !seen.has(c.id))];
          }
          return {
            username,
            platform: singlePlatform,
            streamerName: `${result.data.streamer.display_name} (${label})`,
            streamerAvatar: result.data.streamer.profile_image_url || '',
            clips: finalClips,
            nextCursor: result.data.nextCursor || null
          };
        });
        updateSyncTime();
      } catch (err) {
        if (!silent) {
          setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro na busca'}`);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [days, sortBy]
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('token');
      const initialSearch = params.get('search')?.trim() || '';
      const initialPlatformParam = params.get('platform') || 'all';

      const justConnectedKick = params.has('kick_connected');
      const justConnectedTwitch = params.has('twitch_connected');

      let storedToken = localStorage.getItem('twitch_user_token');
      if (urlToken) {
        storedToken = urlToken;
        localStorage.setItem('twitch_user_token', urlToken);
      } else if (justConnectedTwitch) {
        localStorage.removeItem('twitch_user_token');
        storedToken = 'cookie';
      }

      if (
        urlToken ||
        justConnectedTwitch ||
        justConnectedKick ||
        params.has('kick_auth_error') ||
        params.has('search')
      ) {
        window.history.replaceState({}, document.title, window.location.pathname || '/dashboard');
      }

      if (params.get('kick_auth_error') === 'not_configured') {
        setStatusMessage(
          '⚠️ OAuth da Kick ainda não configurado no servidor. Você já pode seguir canais da Kick manualmente e buscar clipes!'
        );
      } else if (params.has('kick_auth_error')) {
        setStatusMessage(`❌ Falha ao conectar na Kick (${params.get('kick_auth_error')}).`);
      }

      try {
        const authRes = await fetch('/api/auth/status');
        const authData: AuthStatus = await authRes.json();
        if (!authData.authenticated && !storedToken) {
          window.location.replace('/');
          return;
        }
      } catch {
        // Server proxy protects routes
      }

      if (cancelled) return;
      setTwitchToken(storedToken);

      if (initialSearch && redirectSearchToClips && !window.location.pathname.startsWith('/clipes')) {
        router.replace(
          `/clipes?search=${encodeURIComponent(initialSearch)}&platform=${encodeURIComponent(initialPlatformParam)}`
        );
        return;
      }

      await loadUnifiedFeed(false, storedToken);

      if (justConnectedKick && !cancelled) {
        const currentKickFollows = await fetchKickFollows();
        if (currentKickFollows.length <= 1) {
          setKickSyncModalOpen(true);
        }
      }

      if (initialSearch && !cancelled) {
        const targetPlatform: Platform | 'both' =
          initialPlatformParam === 'twitch'
            ? 'twitch'
            : initialPlatformParam === 'kick'
              ? 'kick'
              : 'both';
        if (targetPlatform !== 'both') {
          setPlatformFilter(targetPlatform);
        }
        setSearchInput(initialSearch);
        await runChannelSearch(initialSearch, targetPlatform);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autoRefresh) return;
    const tick = setInterval(() => {
      if (editorOpenRef.current || drawerOpenRef.current || document.hidden) {
        return;
      }
      setAutoRefreshCountdown((prev) => {
        if (prev <= 1) {
          if (activeSearch) {
            void runChannelSearch(activeSearch.username, activeSearch.platform, { silent: true });
          } else {
            void loadUnifiedFeed(true);
          }
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [autoRefresh, activeSearch, runChannelSearch, loadUnifiedFeed]);

  useEffect(() => {
    const FIVE_MINUTES_MS = 5 * 60 * 1000;
    const sweep = () => {
      fetch('/api/health/storage', { cache: 'no-store' }).catch(() => {});
    };
    const timer = setInterval(sweep, FIVE_MINUTES_MS);
    return () => clearInterval(timer);
  }, []);

  async function handleGlobalLogout() {
    localStorage.removeItem('twitch_user_token');
    setTwitchToken(null);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/?switch=1';
  }

  async function handleDisconnectTwitch() {
    localStorage.removeItem('twitch_user_token');
    let hasRemaining = Boolean(kickSession.authenticated);
    let redirectTo: string | null = null;
    try {
      const res = await fetch('/api/twitch/logout', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (typeof data?.hasRemainingSession === 'boolean') {
        hasRemaining = data.hasRemainingSession;
      }
      if (typeof data?.redirectTo === 'string') {
        redirectTo = data.redirectTo;
      }
    } catch {
      // ignore
    }
    setTwitchToken(null);
    setTwitchUser(null);
    setTwitchChannels([]);
    setTwitchLivestreams([]);
    setTwitchClips([]);
    setTwitchMonitoredMeta({ totalClips: 0, monitoredChannels: 0 });
    if (!hasRemaining && !kickSession.authenticated) {
      window.location.href = redirectTo || '/?switch=1';
    }
  }

  async function handleDisconnectKick() {
    let hasRemaining = Boolean(twitchUser || twitchToken);
    let redirectTo: string | null = null;
    try {
      const res = await fetch('/api/kick/logout', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (typeof data?.hasRemainingSession === 'boolean') {
        hasRemaining = data.hasRemainingSession;
      }
      if (typeof data?.redirectTo === 'string') {
        redirectTo = data.redirectTo;
      }
    } catch {
      // ignore
    }
    await fetchKickSession();
    if (!hasRemaining && !twitchUser && !twitchToken) {
      window.location.href = redirectTo || '/?switch=1';
    }
  }

  async function handleFollowKick(e: React.FormEvent) {
    e.preventDefault();
    const username = kickFollowInput.trim();
    if (!username) return;
    setKickFollowLoading(true);
    try {
      const res = await fetch('/api/kick/follows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao seguir canal.');
      }
      setKickFollowInput('');
      await loadUnifiedFeed(true);
    } catch (err) {
      setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro ao seguir canal'}`);
    } finally {
      setKickFollowLoading(false);
    }
  }

  async function handleUnfollowKick(slug: string) {
    try {
      await fetch(`/api/kick/follows/${encodeURIComponent(slug)}`, { method: 'DELETE' });
      await loadUnifiedFeed(true);
    } catch (err) {
      setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro ao remover canal'}`);
    }
  }

  async function handleDownloadMp4(clip: ClipItem) {
    setDownloadingIds((prev) => ({ ...prev, [clip.id]: true }));
    try {
      const mediaParam =
        clip.platform === 'kick' && clip.video_url
          ? `&media_url=${encodeURIComponent(clip.video_url)}`
          : '';
      const res = await fetch(
        `/api/clip-mp4/${encodeURIComponent(clip.id)}?platform=${encodeURIComponent(clip.platform)}${mediaParam}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao baixar');
      }
      const a = document.createElement('a');
      a.href = data.mp4_url;
      a.download = `${clip.id}.mp4`;
      if (clip.platform !== 'kick') {
        a.target = '_blank';
      }
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro no download'}`);
    } finally {
      setDownloadingIds((prev) => ({ ...prev, [clip.id]: false }));
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setActiveSearch(null);
      setActiveFollowedKey(null);
      void loadUnifiedFeed();
      return;
    }
    if (redirectSearchToClips) {
      const platParam =
        platformFilter === 'all' || platformFilter === 'multistream' ? 'all' : platformFilter;
      router.push(
        `/clipes?search=${encodeURIComponent(trimmed)}&platform=${encodeURIComponent(platParam)}`
      );
      return;
    }
    const targetMode: Platform | 'both' =
      platformFilter === 'all' || platformFilter === 'multistream' ? 'both' : platformFilter;
    void runChannelSearch(trimmed, targetMode);
  }

  async function handleLoadMore() {
    if (activeSearch?.platform === 'kick' && activeSearch.nextCursor) {
      setLoadingMore(true);
      try {
        await runChannelSearch(activeSearch.username, 'kick', {
          cursor: activeSearch.nextCursor,
          append: true
        });
      } finally {
        setLoadingMore(false);
      }
      return;
    }
    if (kickNextCursor) {
      setLoadingMore(true);
      try {
        await fetchKickFeed(kickNextCursor, true);
      } catch (err) {
        setStatusMessage(`❌ ${err instanceof Error ? err.message : 'Erro ao paginar'}`);
      } finally {
        setLoadingMore(false);
      }
    }
  }

  const visibleFollowedChannels = useMemo(() => {
    const list: FollowedChannel[] = [];
    if (
      platformFilter === 'all' ||
      platformFilter === 'multistream' ||
      platformFilter === 'twitch'
    ) {
      for (const ch of twitchChannels) {
        list.push({ ...ch, platform: 'twitch', slug: ch.login || ch.slug });
      }
    }
    if (
      platformFilter === 'all' ||
      platformFilter === 'multistream' ||
      platformFilter === 'kick'
    ) {
      for (const ch of kickChannels) {
        list.push({ ...ch, platform: 'kick', login: ch.slug });
      }
    }
    return list.sort((a, b) => Number(Boolean(b.is_live)) - Number(Boolean(a.is_live)));
  }, [platformFilter, twitchChannels, kickChannels]);

  const visibleLivestreams = useMemo(() => {
    let streams: LivestreamItem[] = [];
    if (
      platformFilter === 'all' ||
      platformFilter === 'multistream' ||
      platformFilter === 'twitch'
    ) {
      streams = streams.concat(twitchLivestreams);
    }
    if (
      platformFilter === 'all' ||
      platformFilter === 'multistream' ||
      platformFilter === 'kick'
    ) {
      streams = streams.concat(kickLivestreams);
    }
    return streams.sort((a, b) => {
      if (Boolean(a.is_followed) !== Boolean(b.is_followed)) {
        return a.is_followed ? -1 : 1;
      }
      if (Boolean(a.is_live) !== Boolean(b.is_live)) {
        return a.is_live ? -1 : 1;
      }
      return (b.viewer_count || 0) - (a.viewer_count || 0);
    });
  }, [platformFilter, twitchLivestreams, kickLivestreams]);

  const multistreamSlugsSet = useMemo(() => {
    const grouped = groupFollowedChannelsForDisplay([
      ...twitchChannels.map((c) => ({
        ...c,
        platform: 'twitch' as const,
        slug: c.login || c.slug
      })),
      ...kickChannels.map((c) => ({ ...c, platform: 'kick' as const, login: c.slug }))
    ]);
    const slugs = new Set<string>();
    for (const g of grouped) {
      if (g.platforms.length > 1) {
        const tw = g.byPlatform.twitch?.slug || g.byPlatform.twitch?.login;
        const kk = g.byPlatform.kick?.slug || g.byPlatform.kick?.login;
        if (tw) slugs.add(`twitch:${tw.toLowerCase()}`);
        if (kk) slugs.add(`kick:${kk.toLowerCase()}`);
      }
    }
    return slugs;
  }, [twitchChannels, kickChannels]);

  const displayedClips = useMemo(() => {
    const sourceList = activeSearch
      ? activeSearch.clips
      : [
          ...(platformFilter === 'all' ||
          platformFilter === 'multistream' ||
          platformFilter === 'twitch'
            ? twitchClips
            : []),
          ...(platformFilter === 'all' ||
          platformFilter === 'multistream' ||
          platformFilter === 'kick'
            ? kickClips
            : [])
        ];

    const deduped: ClipItem[] = [];
    const seenKeys = new Set<string>();
    for (const clip of sourceList) {
      if (!activeSearch && platformFilter === 'multistream') {
        const bSlug = (clip.broadcaster_slug || clip.broadcaster_name || '').toLowerCase();
        if (!multistreamSlugsSet.has(`${clip.platform}:${bSlug}`)) {
          continue;
        }
      }
      const key = `${clip.platform}:${clip.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        deduped.push(clip);
      }
    }
    return activeSearch ? deduped : sortClipsList(deduped, sortBy);
  }, [activeSearch, platformFilter, twitchClips, kickClips, sortBy, multistreamSlugsSet]);

  const monitoredChannelsTotal = useMemo(() => {
    if (platformFilter === 'twitch') return twitchMonitoredMeta.monitoredChannels;
    if (platformFilter === 'kick') return kickMonitoredMeta.monitoredChannels;
    return twitchMonitoredMeta.monitoredChannels + kickMonitoredMeta.monitoredChannels;
  }, [platformFilter, twitchMonitoredMeta.monitoredChannels, kickMonitoredMeta.monitoredChannels]);

  const showLoadMore = activeSearch
    ? activeSearch.platform === 'kick' && Boolean(activeSearch.nextCursor)
    : Boolean(kickNextCursor) && (platformFilter === 'all' || platformFilter === 'kick');

  const openStreamDrawerFromLivestreamGroup = useCallback(
    (
      slug: string,
      platformOrBoth: Platform | 'both',
      groupKey?: string,
      group?: GroupedLivestreamItem
    ) => {
      setActiveFollowedKey(groupKey || `${platformOrBoth}:${slug}`);
      if (group) {
        const tw = group.byPlatform.twitch;
        const kk = group.byPlatform.kick;
        setDrawerTarget({
          key: group.key,
          streamerName: group.primary.streamer_name,
          avatar: group.primary.profile_picture,
          primaryPlatform: group.primary.platform,
          platforms: group.platforms,
          twitchSlug: tw?.slug,
          kickSlug: kk?.slug,
          twitchUrl: tw?.stream_url,
          kickUrl: kk?.stream_url,
          isLive: group.is_live,
          viewerCount: group.total_viewer_count,
          category: group.primary.category || group.primary.title
        });
        return;
      }

      const plat: Platform = platformOrBoth === 'both' ? 'twitch' : platformOrBoth;
      setDrawerTarget({
        key: groupKey || `${platformOrBoth}:${slug}`,
        streamerName: slug,
        avatar: '',
        primaryPlatform: plat,
        platforms: platformOrBoth === 'both' ? ['twitch', 'kick'] : [plat],
        twitchSlug: platformOrBoth !== 'kick' ? slug : undefined,
        kickSlug: platformOrBoth !== 'twitch' ? slug : undefined,
        twitchUrl: platformOrBoth !== 'kick' ? `https://twitch.tv/${slug}` : undefined,
        kickUrl: platformOrBoth !== 'twitch' ? `https://kick.com/${slug}` : undefined,
        isLive: false,
        viewerCount: 0
      });
    },
    []
  );

  const openStreamDrawerFromFollowedGroup = useCallback(
    (
      slug: string,
      platformOrBoth: Platform | 'both',
      groupKey?: string,
      group?: GroupedFollowedChannel
    ) => {
      setActiveFollowedKey(groupKey || `${platformOrBoth}:${slug}`);
      if (group) {
        const tw = group.byPlatform.twitch;
        const kk = group.byPlatform.kick;
        const twSlug = tw?.slug || tw?.login;
        const kkSlug = kk?.slug || kk?.login;
        setDrawerTarget({
          key: group.key,
          streamerName: group.primary.name,
          avatar: group.primary.avatar,
          primaryPlatform: group.primary.platform,
          platforms: group.platforms,
          twitchSlug: twSlug,
          kickSlug: kkSlug,
          twitchUrl: twSlug ? tw?.profile_url || `https://twitch.tv/${twSlug}` : undefined,
          kickUrl: kkSlug ? kk?.profile_url || `https://kick.com/${kkSlug}` : undefined,
          isLive: group.is_live,
          viewerCount: group.total_viewer_count
        });
        return;
      }

      const plat: Platform = platformOrBoth === 'both' ? 'twitch' : platformOrBoth;
      setDrawerTarget({
        key: groupKey || `${platformOrBoth}:${slug}`,
        streamerName: slug,
        avatar: '',
        primaryPlatform: plat,
        platforms: platformOrBoth === 'both' ? ['twitch', 'kick'] : [plat],
        twitchSlug: platformOrBoth !== 'kick' ? slug : undefined,
        kickSlug: platformOrBoth !== 'twitch' ? slug : undefined,
        isLive: false,
        viewerCount: 0
      });
    },
    []
  );

  const openClipSocialModal = useCallback(
    (provider: SocialProvider | 'instagram_legacy', clip: ClipItem) => {
      const mediaParam =
        clip.platform === 'kick' && clip.video_url
          ? `&media_url=${encodeURIComponent(clip.video_url)}`
          : '';
      const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
      const encodedId = encodeURIComponent(clip.id);
      if (provider === 'instagram_legacy') {
        setInstagramClip({
          title: clip.title,
          videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
          previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
          durationSeconds: clip.duration || null
        });
        return;
      }
      setSocialPublishClip({
        provider,
        title: clip.title,
        videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
        previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
        durationSeconds: clip.duration || null
      });
    },
    []
  );

  return {
    router,
    mobileMenuOpen,
    setMobileMenuOpen,
    platformFilter,
    setPlatformFilter,
    searchInput,
    setSearchInput,
    days,
    setDays,
    sortBy,
    setSortBy,
    autoRefresh,
    setAutoRefresh,
    autoRefreshCountdown,
    setAutoRefreshCountdown,
    isSyncing,
    twitchClipsLoading,
    kickClipsLoading,
    lastUpdated,
    drawerTarget,
    setDrawerTarget,
    twitchToken,
    twitchUser,
    kickSession,
    twitchChannels,
    kickChannels,
    twitchMonitoredMeta,
    kickMonitoredMeta,
    monitoredChannelsTotal,
    visibleFollowedChannels,
    visibleLivestreams,
    displayedClips,
    activeSearch,
    setActiveSearch,
    activeFollowedKey,
    setActiveFollowedKey,
    statusMessage,
    setStatusMessage,
    kickFollowInput,
    setKickFollowInput,
    kickFollowLoading,
    kickSyncModalOpen,
    setKickSyncModalOpen,
    kickWebAutoSync,
    loadingMore,
    downloadingIds,
    showLoadMore,
    playerClip,
    setPlayerClip,
    editorClip,
    setEditorClip,
    instagramClip,
    setInstagramClip,
    socialProviders,
    socialProvidersLoading,
    integrationBanner,
    setIntegrationBanner,
    socialPublishClip,
    setSocialPublishClip,
    uploadQueue,
    enqueueUpload,
    updateUpload,
    dismissUpload,
    clearFinishedUploads,
    fetchSocialProviders,
    fetchKickSession,
    loadUnifiedFeed,
    runChannelSearch,
    handleGlobalLogout,
    handleDisconnectTwitch,
    handleDisconnectKick,
    handleFollowKick,
    handleUnfollowKick,
    handleDownloadMp4,
    handleSearchSubmit,
    handleLoadMore,
    openStreamDrawerFromLivestreamGroup,
    openStreamDrawerFromFollowedGroup,
    openClipSocialModal
  };
}

export type RadarWorkspaceController = ReturnType<typeof useRadarWorkspace>;

export function RadarWorkspaceShell({
  workspace,
  showTopbar = true,
  children
}: {
  workspace: RadarWorkspaceController;
  showTopbar?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen bg-[#070B0A] font-sans text-[#F4F7F6]">
      {/* Brilho radial sutil esmeralda/violeta fixo no topo */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[420px] lg:left-60 bg-[radial-gradient(ellipse_70%_45%_at_35%_-10%,rgba(16,185,129,0.08),transparent_70%),radial-gradient(ellipse_55%_40%_at_85%_0%,rgba(139,92,246,0.06),transparent_70%)]"
      />

      <DashboardSidebar
        mobileOpen={workspace.mobileMenuOpen}
        onCloseMobile={() => workspace.setMobileMenuOpen(false)}
        platformFilter={workspace.platformFilter}
        followedChannels={workspace.visibleFollowedChannels}
        activeFollowedKey={workspace.activeFollowedKey}
        onSelectChannel={workspace.openStreamDrawerFromFollowedGroup}
        kickFollowInput={workspace.kickFollowInput}
        onChangeKickFollowInput={workspace.setKickFollowInput}
        kickFollowLoading={workspace.kickFollowLoading}
        onSubmitKickFollow={workspace.handleFollowKick}
        onUnfollowKick={workspace.handleUnfollowKick}
        twitchUser={workspace.twitchUser}
        kickSession={workspace.kickSession}
        onDisconnectTwitch={workspace.handleDisconnectTwitch}
        onDisconnectKick={workspace.handleDisconnectKick}
        onGlobalLogout={workspace.handleGlobalLogout}
        onRefreshFollowed={() => void workspace.loadUnifiedFeed(true)}
        isRefreshingFollowed={workspace.isSyncing}
        onOpenKickSync={() => workspace.setKickSyncModalOpen(true)}
        kickWebAutoSync={workspace.kickWebAutoSync}
      />

      <div className="relative z-10 flex min-h-screen flex-col lg:pl-60">
        {showTopbar && (
          <DashboardTopbar
            onOpenMobileMenu={() => workspace.setMobileMenuOpen(true)}
            platformFilter={workspace.platformFilter}
            onChangePlatformFilter={(next) => {
              workspace.setPlatformFilter(next);
              if (workspace.activeSearch && workspace.searchInput.trim() && next !== 'all') {
                void workspace.runChannelSearch(
                  workspace.searchInput.trim(),
                  next === 'multistream' ? 'both' : next
                );
              }
            }}
            searchInput={workspace.searchInput}
            onChangeSearchInput={workspace.setSearchInput}
            onClearSearch={() => {
              if (workspace.activeSearch) {
                workspace.setActiveSearch(null);
                workspace.setActiveFollowedKey(null);
              }
            }}
            days={workspace.days}
            onChangeDays={(nextDays) => {
              workspace.setDays(nextDays);
              if (workspace.activeSearch) {
                void workspace.runChannelSearch(
                  workspace.activeSearch.username,
                  workspace.activeSearch.platform,
                  { targetDays: nextDays }
                );
              } else {
                void workspace.loadUnifiedFeed(false, undefined, nextDays, workspace.sortBy);
              }
            }}
            sortBy={workspace.sortBy}
            onChangeSortBy={(nextSort) => {
              workspace.setSortBy(nextSort);
              if (nextSort === 'az') return;
              if (workspace.activeSearch) {
                void workspace.runChannelSearch(
                  workspace.activeSearch.username,
                  workspace.activeSearch.platform,
                  { targetSort: nextSort }
                );
              } else {
                void workspace.loadUnifiedFeed(false, undefined, workspace.days, nextSort);
              }
            }}
            autoRefresh={workspace.autoRefresh}
            onChangeAutoRefresh={(next) => {
              workspace.setAutoRefresh(next);
              if (next) workspace.setAutoRefreshCountdown(30);
            }}
            autoRefreshCountdownSec={workspace.autoRefreshCountdown}
            isSyncing={workspace.isSyncing}
            onManualSync={() => {
              if (workspace.activeSearch) {
                void workspace.runChannelSearch(
                  workspace.activeSearch.username,
                  workspace.activeSearch.platform
                );
              } else {
                void workspace.loadUnifiedFeed(true);
              }
            }}
            lastUpdated={workspace.lastUpdated}
            onSubmitSearch={workspace.handleSearchSubmit}
            onGlobalLogout={workspace.handleGlobalLogout}
          />
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-4 pb-16 lg:px-6">
          {children}
        </main>
      </div>

      {/* Indicador flutuante discreto no canto inferior direito (apenas para avisos/erros — sem banner fixo de Sync) */}
      {workspace.statusMessage && (
        <div
          role="status"
          className="fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-2.5 rounded-xl border border-emerald-400/25 bg-[#0C1211]/95 px-3.5 py-2.5 text-xs text-[#F4F7F6] shadow-2xl backdrop-blur-xl"
        >
          <span className="min-w-0 flex-1 leading-relaxed">{workspace.statusMessage}</span>
          <button
            type="button"
            onClick={() => workspace.setStatusMessage(null)}
            aria-label="Fechar aviso"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#94A39F] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <StreamClipsDrawer
        target={workspace.drawerTarget}
        days={workspace.days}
        onChangeDays={(nextDays) => {
          workspace.setDays(nextDays);
          void workspace.loadUnifiedFeed(true, undefined, nextDays, workspace.sortBy);
        }}
        sortBy={workspace.sortBy}
        downloadingIds={workspace.downloadingIds}
        onClose={() => {
          workspace.setDrawerTarget(null);
          workspace.setActiveFollowedKey(null);
        }}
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
        onDownloadClip={workspace.handleDownloadMp4}
        onSendToTikTok={(clip) => workspace.openClipSocialModal('tiktok', clip)}
      />

      <PlayerModal
        clipId={workspace.playerClip?.id || null}
        platform={workspace.playerClip?.platform || 'twitch'}
        videoUrl={workspace.playerClip?.videoUrl}
        onClose={() => workspace.setPlayerClip(null)}
      />

      <VerticalEditorModal
        clipId={workspace.editorClip?.id || null}
        platform={workspace.editorClip?.platform || 'twitch'}
        clipTitle={workspace.editorClip?.title || ''}
        clipVideoUrl={workspace.editorClip?.videoUrl}
        socialProviders={workspace.socialProviders}
        onRefreshIntegrations={() => void workspace.fetchSocialProviders()}
        onEnqueueUpload={workspace.enqueueUpload}
        onUpdateUpload={workspace.updateUpload}
        onOpenIntegrations={() => {
          workspace.setEditorClip(null);
          workspace.router.push('/integracoes');
        }}
        onClose={() => workspace.setEditorClip(null)}
      />

      <InstagramPublishModal
        isOpen={Boolean(workspace.instagramClip)}
        onClose={() => workspace.setInstagramClip(null)}
        videoBlob={null}
        videoUrl={workspace.instagramClip?.videoUrl}
        previewUrl={workspace.instagramClip?.previewUrl}
        defaultTitle={workspace.instagramClip?.title || ''}
        durationSeconds={workspace.instagramClip?.durationSeconds ?? null}
        onConnectionChanged={() => void workspace.fetchSocialProviders()}
        onEnqueueUpload={workspace.enqueueUpload}
        onUpdateUpload={workspace.updateUpload}
      />

      <SocialPublishModal
        isOpen={Boolean(workspace.socialPublishClip)}
        onClose={() => workspace.setSocialPublishClip(null)}
        providers={workspace.socialProviders}
        targetProvider={workspace.socialPublishClip?.provider || null}
        onRefreshProviders={() => void workspace.fetchSocialProviders()}
        onEnqueueUpload={workspace.enqueueUpload}
        onUpdateUpload={workspace.updateUpload}
        onOpenIntegrations={() => {
          workspace.setSocialPublishClip(null);
          workspace.router.push('/integracoes');
        }}
        videoBlob={null}
        videoUrl={workspace.socialPublishClip?.videoUrl}
        previewUrl={workspace.socialPublishClip?.previewUrl}
        defaultTitle={workspace.socialPublishClip?.title || ''}
        durationSeconds={workspace.socialPublishClip?.durationSeconds ?? null}
      />

      <PublishQueueDock
        items={workspace.uploadQueue}
        onUpdateItem={workspace.updateUpload}
        onDismissItem={workspace.dismissUpload}
        onClearFinished={workspace.clearFinishedUploads}
      />

      <KickFollowsSyncModal
        isOpen={workspace.kickSyncModalOpen}
        onClose={() => workspace.setKickSyncModalOpen(false)}
        twitchToken={workspace.twitchToken}
        twitchConnected={Boolean(workspace.twitchUser)}
        webAutoSyncConnected={workspace.kickWebAutoSync}
        onSynced={async (msg) => {
          workspace.setStatusMessage(msg);
          await workspace.loadUnifiedFeed(true);
        }}
      />
    </div>
  );
}
