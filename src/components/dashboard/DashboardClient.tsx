'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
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
import { DashboardSidebar, type DashboardSectionTab } from './DashboardSidebar';
import { DashboardTopbar } from './DashboardTopbar';
import { KpiBentoGrid } from './KpiBentoGrid';
import { LivestreamsGrid } from './LivestreamsGrid';
import { ClipsGrid } from './ClipsGrid';
import {
  StreamerAvatar,
  groupFollowedChannelsForDisplay,
  type GroupedFollowedChannel,
  type GroupedLivestreamItem
} from './PlatformVisuals';
import {
  StreamClipsDrawer,
  type StreamClipsDrawerTarget
} from './StreamClipsDrawer';
import { MyClipsPanel } from './MyClipsPanel';
import { PlayerModal } from './PlayerModal';
import { VerticalEditorModal } from './VerticalEditorModal';
import { InstagramPublishModal } from './InstagramPublishModal';
import { IntegrationsPanel } from './IntegrationsPanel';
import {
  PublishQueueDock,
  type BackgroundUploadItem
} from './PublishQueueDock';
import { SocialPublishModal } from './SocialPublishModal';
import { KickFollowsSyncModal } from './KickFollowsSyncModal';
import type { ProviderConfigStatus, SocialProvider } from '@/lib/integrations/types';

interface ActiveSearchState {
  username: string;
  platform: Platform;
  streamerName: string;
  streamerAvatar: string;
  clips: ClipItem[];
  nextCursor: string | null;
}

function parseChannelSearchInput(raw: string): { slug: string; forcedPlatform: Platform | null } {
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

function sortClipsList(clips: ClipItem[], sortBy: SortMode): ClipItem[] {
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

export function DashboardClient() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardSectionTab>('feed');

  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [days, setDays] = useState('7');
  const [sortBy, setSortBy] = useState<SortMode>('velocity');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [autoRefreshCountdown, setAutoRefreshCountdown] = useState(30);
  const [isSyncing, setIsSyncing] = useState(false);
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

  const [activeSearch, setActiveSearch] = useState<ActiveSearchState | null>(null);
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

    if (
      tab === 'feed' ||
      tab === 'live' ||
      tab === 'clips' ||
      tab === 'my-clips' ||
      tab === 'integrations'
    ) {
      setActiveTab(tab);
    } else if (connected || integrationError) {
      setActiveTab('integrations');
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
  }, [fetchSocialProviders]);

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
        const res = await fetch(`/api/followed-feed?days=${targetDays}&sort=${apiSort}`, {
          headers
        });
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
    [twitchToken, days, sortBy]
  );

  const loadUnifiedFeed = useCallback(
    async (
      silent = false,
      tokenOverride?: string | null,
      targetDays = days,
      targetSort = sortBy
    ) => {
      setIsSyncing(true);
      if (!silent) {
        setStatusMessage('Sincronizando canais, transmissões ao vivo e clipes da Twitch & Kick...');
      }
      try {
        await Promise.all([
          fetchKickSession(),
          fetchKickFollows(),
          fetchKickLivestreams(),
          fetchTwitchFollowed(tokenOverride, targetDays, targetSort),
          fetchKickFeed(null, false, targetDays, targetSort).catch(() => {})
        ]);
        if (!silent) setStatusMessage(null);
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
      days,
      sortBy
    ]
  );

  const runChannelSearch = useCallback(
    async (
      rawUsername: string,
      platform: Platform | 'both',
      options: {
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
      } = options;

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
        if (!silent) {
          setStatusMessage(`Buscando clipes virais de ${username} na Twitch & Kick...`);
        }
        try {
          const [twRes, kkRes] = await Promise.all([
            fetchSinglePlatform('twitch').catch(() => null),
            fetchSinglePlatform('kick').catch(() => null)
          ]);

          const twClips: ClipItem[] = twRes?.ok ? twRes.data.clips || [] : [];
          const kkClips: ClipItem[] = kkRes?.ok ? kkRes.data.clips || [] : [];

          if (!twRes?.ok && !kkRes?.ok) {
            throw new Error(
              kkRes?.data?.error || twRes?.data?.error || 'Streamer não encontrado na Twitch nem na Kick.'
            );
          }

          setStatusMessage(null);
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
              ? kkRes?.data?.streamer?.profile_image_url || twRes?.data?.streamer?.profile_image_url || ''
              : twRes?.data?.streamer?.profile_image_url || kkRes?.data?.streamer?.profile_image_url || '';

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
        }
        return;
      }

      const singlePlatform: Platform = effectiveMode === 'both' ? 'kick' : effectiveMode;
      const label = singlePlatform === 'kick' ? 'Kick' : 'Twitch';
      if (!silent && !append) {
        setStatusMessage(`Buscando clipes virais de ${username} na ${label}...`);
      }

      try {
        const result = await fetchSinglePlatform(singlePlatform);
        if (!result.ok) {
          throw new Error(result.data?.error || 'Erro ao buscar clipes');
        }

        setStatusMessage(null);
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
      }
    },
    [days, sortBy]
  );

  // Inicialização & proteção de rota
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
        // Sessão da Twitch agora fica segura em cookie HttpOnly + PostgreSQL no servidor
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
        window.history.replaceState({}, document.title, '/dashboard');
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
        // Server middleware protects /dashboard
      }

      if (cancelled) return;
      setTwitchToken(storedToken);
      await loadUnifiedFeed(false, storedToken);

      if (justConnectedKick && !cancelled) {
        const currentKickFollows = await fetchKickFollows();
        if (currentKickFollows.length <= 1) {
          setKickSyncModalOpen(true);
        }
      }

      if (initialSearch && !cancelled) {
        const targetPlatform: Platform = initialPlatformParam === 'twitch' ? 'twitch' : 'kick';
        setPlatformFilter(targetPlatform);
        setSearchInput(initialSearch);
        await runChannelSearch(initialSearch, targetPlatform);
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-Refresh silencioso de 30 segundos com contagem regressiva e limpeza no unmount
  const drawerOpenRef = useRef(false);
  useEffect(() => {
    drawerOpenRef.current = Boolean(drawerTarget);
  }, [drawerTarget]);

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

  // Limpeza automática de cache de 5 em 5 minutos (Vercel Blob + /tmp), preservando uploads em andamento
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
    window.location.href = '/';
  }

  async function handleDisconnectTwitch() {
    localStorage.removeItem('twitch_user_token');
    await fetch('/api/twitch/logout', { method: 'POST' }).catch(() => {});
    setTwitchToken(null);
    setTwitchUser(null);
    setTwitchChannels([]);
    setTwitchLivestreams([]);
    setTwitchClips([]);
    setTwitchMonitoredMeta({ totalClips: 0, monitoredChannels: 0 });
  }

  async function handleDisconnectKick() {
    await fetch('/api/kick/logout', { method: 'POST' }).catch(() => {});
    await fetchKickSession();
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
      alert(`❌ ${err instanceof Error ? err.message : 'Erro no download'}`);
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
      loadUnifiedFeed();
      return;
    }
    const targetMode: Platform | 'both' =
      platformFilter === 'all' || platformFilter === 'multistream' ? 'both' : platformFilter;
    runChannelSearch(trimmed, targetMode);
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
      ...twitchChannels.map((c) => ({ ...c, platform: 'twitch' as const, slug: c.login || c.slug })),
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

  const showLivestreamsSection =
    !activeSearch && (activeTab === 'feed' || activeTab === 'live');
  const showClipsSection =
    Boolean(activeSearch) || activeTab === 'feed' || activeTab === 'clips';
  const showMyClipsSection = !activeSearch && activeTab === 'my-clips';
  const showIntegrationsSection = !activeSearch && activeTab === 'integrations';
  const showKpiBento = !showIntegrationsSection && !showMyClipsSection;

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

  return (
    <div className="relative min-h-screen bg-[#070B0A] text-zinc-100">
      {/* Glow superior sutil esmeralda/violeta sobre fundo #070B0A */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-80 lg:left-60 bg-[radial-gradient(ellipse_62%_50%_at_50%_-15%,rgba(16,185,129,0.065)_0%,rgba(124,58,237,0.035)_48%,transparent_75%)]"
      />

      {/* Coluna 1: Sidebar Fixa (Desktop) / Drawer (Mobile) */}
      <DashboardSidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setActiveSearch(null);
          setActiveFollowedKey(null);
          setDrawerTarget(null);
          setSearchInput('');
        }}
        platformFilter={platformFilter}
        onChangePlatformFilter={(next) => {
          setPlatformFilter(next);
          if (activeSearch && next !== 'all') {
            runChannelSearch(
              activeSearch.username,
              next === 'multistream' ? 'both' : next
            );
          }
        }}
        followedChannels={visibleFollowedChannels}
        activeFollowedKey={activeFollowedKey}
        onSelectChannel={openStreamDrawerFromFollowedGroup}
        kickFollowInput={kickFollowInput}
        onChangeKickFollowInput={setKickFollowInput}
        kickFollowLoading={kickFollowLoading}
        onSubmitKickFollow={handleFollowKick}
        onUnfollowKick={handleUnfollowKick}
        twitchUser={twitchUser}
        kickSession={kickSession}
        onDisconnectTwitch={handleDisconnectTwitch}
        onDisconnectKick={handleDisconnectKick}
        onGlobalLogout={handleGlobalLogout}
        onRefreshFollowed={() => void loadUnifiedFeed(true)}
        isRefreshingFollowed={isSyncing}
        onOpenKickSync={() => setKickSyncModalOpen(true)}
        kickWebAutoSync={kickWebAutoSync}
      />

      {/* Coluna 2: Área Principal */}
      <div className="relative z-10 flex min-h-screen flex-col lg:pl-60">
        {/* Topbar enxuta */}
        <DashboardTopbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          platformFilter={platformFilter}
          onChangePlatformFilter={(next) => {
            setPlatformFilter(next);
            if (activeSearch && searchInput.trim() && next !== 'all') {
              runChannelSearch(
                searchInput.trim(),
                next === 'multistream' ? 'both' : next
              );
            }
          }}
          searchInput={searchInput}
          onChangeSearchInput={setSearchInput}
          onClearSearch={() => {
            if (activeSearch) {
              setActiveSearch(null);
              setActiveFollowedKey(null);
            }
          }}
          days={days}
          onChangeDays={(nextDays) => {
            setDays(nextDays);
            if (activeSearch) {
              runChannelSearch(activeSearch.username, activeSearch.platform, {
                targetDays: nextDays
              });
            } else {
              loadUnifiedFeed(false, undefined, nextDays, sortBy);
            }
          }}
          sortBy={sortBy}
          onChangeSortBy={(nextSort) => {
            setSortBy(nextSort);
            if (nextSort === 'az') return;
            if (activeSearch) {
              runChannelSearch(activeSearch.username, activeSearch.platform, {
                targetSort: nextSort
              });
            } else {
              loadUnifiedFeed(false, undefined, days, nextSort);
            }
          }}
          autoRefresh={autoRefresh}
          onChangeAutoRefresh={(next) => {
            setAutoRefresh(next);
            if (next) setAutoRefreshCountdown(30);
          }}
          autoRefreshCountdownSec={autoRefreshCountdown}
          isSyncing={isSyncing}
          onManualSync={() => {
            if (activeSearch) {
              void runChannelSearch(activeSearch.username, activeSearch.platform);
            } else {
              void loadUnifiedFeed(true);
            }
          }}
          lastUpdated={lastUpdated}
          onSubmitSearch={handleSearchSubmit}
        />

        <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 py-4 pb-16 lg:px-6">
          {statusMessage && (
            <div className="rounded-xl border border-white/[0.06] bg-[#0E1312]/90 px-3.5 py-2 text-xs text-zinc-300 backdrop-blur-md">
              {statusMessage}
            </div>
          )}

          {/* Faixa Compacta de Resumo */}
          {showKpiBento && (
            <KpiBentoGrid
              livestreams={visibleLivestreams}
              clips={displayedClips}
              platformFilter={platformFilter}
              totalTwitchClips={twitchMonitoredMeta.totalClips}
              totalKickClips={kickMonitoredMeta.totalClips}
              monitoredChannelsCount={monitoredChannelsTotal}
              followedChannelsCount={visibleFollowedChannels.length}
              isChannelSearch={Boolean(activeSearch)}
              onSelectTopClip={(clip) =>
                setPlayerClip({ id: clip.id, platform: clip.platform, videoUrl: clip.video_url })
              }
              onEditTopClip9x16={(clip) =>
                setEditorClip({
                  id: clip.id,
                  platform: clip.platform,
                  title: clip.title,
                  videoUrl: clip.video_url
                })
              }
            />
          )}

          {/* Header de canal buscado (quando houver busca ativa por Enter) */}
          {activeSearch && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#0E1312]/90 px-4 py-3 backdrop-blur-md">
              <div className="flex items-center gap-2.5">
                <StreamerAvatar
                  src={activeSearch.streamerAvatar}
                  name={activeSearch.streamerName}
                  platform={activeSearch.platform}
                  ringClassName="ring-[#0E1312]"
                />
                <div>
                  <h2 className="text-sm font-semibold text-white">{activeSearch.streamerName}</h2>
                  <p className="text-xs text-zinc-400">
                    <span className="font-mono font-medium tabular-nums text-zinc-200">
                      {activeSearch.clips.length}
                    </span>{' '}
                    clipes no período
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveSearch(null);
                  setActiveFollowedKey(null);
                  setSearchInput('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#141B19] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-emerald-400/25 hover:text-white transition cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </button>
            </section>
          )}

          {/* Seção 1: Monitoramento Ao Vivo (3 densidades) + Offline (N) recolhível */}
          {showLivestreamsSection && (
            <LivestreamsGrid
              streams={visibleLivestreams}
              followedChannels={visibleFollowedChannels}
              platformFilter={platformFilter}
              sortBy={sortBy}
              filterQuery={!activeSearch ? searchInput : ''}
              onSelectChannelClips={openStreamDrawerFromLivestreamGroup}
            />
          )}

          {/* Seção 2: Clipes Virais */}
          {showClipsSection && (
            <ClipsGrid
              clips={displayedClips}
              sortBy={sortBy}
              isChannelSearch={Boolean(activeSearch)}
              downloadingIds={downloadingIds}
              onWatch={(id, platform, videoUrl) => setPlayerClip({ id, platform, videoUrl })}
              onDownload={handleDownloadMp4}
              onOpenEditor={(id, platform, videoUrl) => {
                const found = displayedClips.find((c) => c.id === id);
                setEditorClip({
                  id,
                  platform,
                  title: found?.title,
                  videoUrl: videoUrl || found?.video_url
                });
              }}
              onSendToTikTok={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setSocialPublishClip({
                  provider: 'tiktok',
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
              onSendToInstagram={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setInstagramClip({
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
              onSendToYouTube={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setSocialPublishClip({
                  provider: 'youtube',
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
              showLoadMore={showLoadMore}
              loadingMore={loadingMore}
              onLoadMore={handleLoadMore}
            />
          )}

          {/* Seção: Meus Clipes Criados (somente clipes feitos pela própria pessoa na Twitch e na Kick) */}
          {showMyClipsSection && (
            <MyClipsPanel
              downloadingIds={downloadingIds}
              onWatch={(id, platform, videoUrl) => setPlayerClip({ id, platform, videoUrl })}
              onDownload={handleDownloadMp4}
              onOpenEditor={(clip) =>
                setEditorClip({
                  id: clip.id,
                  platform: clip.platform,
                  title: clip.title,
                  videoUrl: clip.video_url
                })
              }
              onSendToTikTok={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setSocialPublishClip({
                  provider: 'tiktok',
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
              onSendToInstagram={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setInstagramClip({
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
              onSendToYouTube={(clip) => {
                const mediaParam =
                  clip.platform === 'kick' && clip.video_url
                    ? `&media_url=${encodeURIComponent(clip.video_url)}`
                    : '';
                const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
                const encodedId = encodeURIComponent(clip.id);
                setSocialPublishClip({
                  provider: 'youtube',
                  title: clip.title,
                  videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
                  previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
                  durationSeconds: clip.duration || null
                });
              }}
            />
          )}

          {/* Seção: Integrações OAuth (TikTok, YouTube Shorts, Instagram Reels) */}
          {showIntegrationsSection && (
            <IntegrationsPanel
              providers={socialProviders}
              loading={socialProvidersLoading}
              banner={integrationBanner}
              onDismissBanner={() => setIntegrationBanner(null)}
              onRefresh={() => void fetchSocialProviders()}
              onDisconnected={(provider) => {
                const label =
                  provider === 'youtube'
                    ? 'YouTube Shorts'
                    : provider === 'instagram'
                      ? 'Instagram Reels'
                      : 'TikTok';
                setIntegrationBanner({
                  kind: 'success',
                  message: `Conta ${label} desconectada.`
                });
                void fetchSocialProviders();
              }}
            />
          )}
        </main>
      </div>

      {/* Drawer Lateral de Clipes (Slide-over sem perder contexto da tela Ao Vivo) */}
      <StreamClipsDrawer
        target={drawerTarget}
        days={days}
        onChangeDays={(nextDays) => {
          setDays(nextDays);
          void loadUnifiedFeed(true, undefined, nextDays, sortBy);
        }}
        sortBy={sortBy}
        downloadingIds={downloadingIds}
        onClose={() => {
          setDrawerTarget(null);
          setActiveFollowedKey(null);
        }}
        onWatchClip={(id, platform, videoUrl) =>
          setPlayerClip({ id, platform, videoUrl })
        }
        onOpenEditor9x16={(clip) =>
          setEditorClip({
            id: clip.id,
            platform: clip.platform,
            title: clip.title,
            videoUrl: clip.video_url
          })
        }
        onDownloadClip={handleDownloadMp4}
        onSendToTikTok={(clip) => {
          const mediaParam =
            clip.platform === 'kick' && clip.video_url
              ? `&media_url=${encodeURIComponent(clip.video_url)}`
              : '';
          const qs = `platform=${encodeURIComponent(clip.platform)}${mediaParam}`;
          const encodedId = encodeURIComponent(clip.id);
          setSocialPublishClip({
            provider: 'tiktok',
            title: clip.title,
            videoUrl: `/api/download-mp4/${encodedId}?${qs}`,
            previewUrl: `/api/stream-mp4/${encodedId}?${qs}`,
            durationSeconds: clip.duration || null
          });
        }}
      />

      {/* Modal Player */}
      <PlayerModal
        clipId={playerClip?.id || null}
        platform={playerClip?.platform || 'twitch'}
        videoUrl={playerClip?.videoUrl}
        onClose={() => setPlayerClip(null)}
      />

      {/* Modal Estúdio Vertical 9:16 */}
      <VerticalEditorModal
        clipId={editorClip?.id || null}
        platform={editorClip?.platform || 'twitch'}
        clipTitle={editorClip?.title || ''}
        clipVideoUrl={editorClip?.videoUrl}
        socialProviders={socialProviders}
        onRefreshIntegrations={() => void fetchSocialProviders()}
        onEnqueueUpload={enqueueUpload}
        onUpdateUpload={updateUpload}
        onOpenIntegrations={() => {
          setActiveSearch(null);
          setActiveTab('integrations');
        }}
        onClose={() => setEditorClip(null)}
      />

      {/* Modal Envio Direto para o Instagram Reels (cards de clipes) */}
      <InstagramPublishModal
        isOpen={Boolean(instagramClip)}
        onClose={() => setInstagramClip(null)}
        videoBlob={null}
        videoUrl={instagramClip?.videoUrl}
        previewUrl={instagramClip?.previewUrl}
        defaultTitle={instagramClip?.title || ''}
        durationSeconds={instagramClip?.durationSeconds ?? null}
        onConnectionChanged={() => void fetchSocialProviders()}
        onEnqueueUpload={enqueueUpload}
        onUpdateUpload={updateUpload}
      />

      {/* Modal Individual por Plataforma (TikTok ou YouTube Shorts) */}
      <SocialPublishModal
        isOpen={Boolean(socialPublishClip)}
        onClose={() => setSocialPublishClip(null)}
        providers={socialProviders}
        targetProvider={socialPublishClip?.provider || null}
        onRefreshProviders={() => void fetchSocialProviders()}
        onEnqueueUpload={enqueueUpload}
        onUpdateUpload={updateUpload}
        onOpenIntegrations={() => {
          setSocialPublishClip(null);
          setActiveSearch(null);
          setActiveTab('integrations');
        }}
        videoBlob={null}
        videoUrl={socialPublishClip?.videoUrl}
        previewUrl={socialPublishClip?.previewUrl}
        defaultTitle={socialPublishClip?.title || ''}
        durationSeconds={socialPublishClip?.durationSeconds ?? null}
      />

      {/* Fila Flutuante Turbo de Uploads em 2º Plano */}
      <PublishQueueDock
        items={uploadQueue}
        onUpdateItem={updateUpload}
        onDismissItem={dismissUpload}
        onClearFinished={clearFinishedUploads}
      />
      {/* Modal Sincronizar Seguidos da Kick */}
      <KickFollowsSyncModal
        isOpen={kickSyncModalOpen}
        onClose={() => setKickSyncModalOpen(false)}
        twitchToken={twitchToken}
        twitchConnected={Boolean(twitchUser)}
        webAutoSyncConnected={kickWebAutoSync}
        onSynced={async (msg) => {
          setStatusMessage(msg);
          await loadUnifiedFeed(true);
        }}
      />
    </div>
  );
}
