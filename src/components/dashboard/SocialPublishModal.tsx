'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Hash,
  Link2,
  Loader2,
  Pin,
  Plus,
  RotateCcw,
  Send,
  Unlink,
  X,
  Zap
} from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import {
  ensureHashtagPrefix,
  formatHashtagInputString,
  loadPublishPresets,
  normalizeHashtagTokens,
  type PublishPresetsState,
  recordUsedPublishCaptionAndTags,
  savePublishPresets,
  upsertSavedCaptionPhrase,
  upsertSavedHashtagChip
} from '@/lib/studioPresets';
import type { BackgroundUploadItem } from './PublishQueueDock';
import type {
  ProviderConfigStatus,
  PublishJobRecord,
  PublishMetadataByProvider,
  PublishTargetState,
  SocialProvider,
  TikTokCreatorInfo,
  TikTokPrivacyLevel,
  VerticalCropConfig
} from '@/lib/integrations/types';

export interface SocialPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: ProviderConfigStatus[];
  /** Quando informado, abre o modal exclusivamente para uma única plataforma (ex.: 'tiktok' ou 'youtube') */
  targetProvider?: SocialProvider | null;
  onOpenIntegrations: () => void;
  onRefreshProviders?: () => void;
  onEnqueueUpload?: (item: BackgroundUploadItem) => void;
  onUpdateUpload?: (id: string, patch: Partial<BackgroundUploadItem>) => void;
  videoBlob?: Blob | null;
  videoUrl?: string;
  previewUrl?: string;
  posterUrl?: string | null;
  cropConfig?: VerticalCropConfig | null;
  defaultTitle?: string;
  durationSeconds?: number | null;
}

const PROVIDER_ICON: Record<SocialProvider, React.ReactNode> = {
  tiktok: <SiTiktok className="h-4 w-4" />,
  youtube: <SiYoutube className="h-4 w-4" />,
  instagram: <SiInstagram className="h-4 w-4" />
};

const TIKTOK_PRIVACY_LABELS: Record<TikTokPrivacyLevel, string> = {
  PUBLIC_TO_EVERYONE: 'Público (Todos)',
  MUTUAL_FOLLOW_FRIENDS: 'Amigos (Seguidores mútuos)',
  FOLLOWER_OF_CREATOR: 'Seguidores',
  SELF_ONLY: 'Privado (Somente eu)'
};

const PROVIDER_LABEL: Record<SocialProvider, string> = {
  tiktok: 'TikTok',
  youtube: 'YouTube Shorts',
  instagram: 'Instagram Reels'
};

const PROVIDER_THEME: Record<
  SocialProvider,
  {
    headerBadge: string;
    subtitle: string;
    submitBtn: string;
    defaultTags: string;
    quickTags: string[];
    connectHref: string;
  }
> = {
  tiktok: {
    headerBadge: 'bg-gradient-to-r from-[#ff0050] to-[#00f2ea] text-zinc-950',
    subtitle: 'TikTok Content Posting API v2 · OAuth 2.0',
    submitBtn:
      'bg-gradient-to-r from-[#ff0050] to-[#00f2ea] text-zinc-950 font-bold hover:opacity-90',
    defaultTags: '#tiktok #clips #gaming #viral',
    quickTags: ['#tiktok', '#clips', '#gaming', '#fyp', '#viral'],
    connectHref: '/api/integrations/tiktok/connect'
  },
  youtube: {
    headerBadge: 'bg-red-600 text-white',
    subtitle: 'YouTube Data API v3 · Shorts OAuth 2.0',
    submitBtn: 'bg-red-600 text-white font-bold hover:bg-red-500',
    defaultTags: '#Shorts #clips #gaming #viral',
    quickTags: ['#Shorts', '#clips', '#gaming', '#live', '#viral'],
    connectHref: '/api/integrations/youtube/connect'
  },
  instagram: {
    headerBadge: 'bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white',
    subtitle: 'Meta Graph API v21.0 · Unified Login',
    submitBtn:
      'bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white font-bold hover:opacity-95',
    defaultTags: '#reels #clips #gaming #viral',
    quickTags: ['#reels', '#clips', '#gaming', '#fyp', '#viral'],
    connectHref: '/api/auth/instagram'
  }
};

const STATUS_BADGE: Record<
  PublishTargetState,
  { label: string; className: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Na fila',
    className: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
    icon: <Clock className="h-3.5 w-3.5" />
  },
  publishing: {
    label: 'Publicando...',
    className: 'border-purple-500/40 bg-purple-500/15 text-purple-200',
    icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />
  },
  published: {
    label: 'Publicado',
    className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />
  },
  error: {
    label: 'Erro',
    className: 'border-red-500/40 bg-red-500/15 text-red-300',
    icon: <AlertTriangle className="h-3.5 w-3.5" />
  }
};

export function SocialPublishModal({
  isOpen,
  onClose,
  providers,
  targetProvider = null,
  onOpenIntegrations,
  onRefreshProviders,
  onEnqueueUpload,
  onUpdateUpload,
  videoBlob = null,
  videoUrl,
  previewUrl,
  posterUrl = null,
  cropConfig = null,
  defaultTitle = '',
  durationSeconds = null
}: SocialPublishModalProps) {
  const sessionRunRef = useRef(0);
  const singleConfig = useMemo(
    () => (targetProvider ? providers.find((p) => p.provider === targetProvider) || null : null),
    [providers, targetProvider]
  );

  const connectedProviders = useMemo(
    () => providers.filter((p) => Boolean(p.account)),
    [providers]
  );

  const [selected, setSelected] = useState<SocialProvider[]>([]);
  const [title, setTitle] = useState(defaultTitle);
  const [caption, setCaption] = useState(defaultTitle);
  const [hashtags, setHashtags] = useState('#clips #gaming #viral');
  const [publishPresets, setPublishPresets] = useState<PublishPresetsState>(() =>
    loadPublishPresets()
  );
  const [newPhraseDraft, setNewPhraseDraft] = useState('');
  const [newTagDraft, setNewTagDraft] = useState('');
  // TikTok Direct Post UX Compliance: sem valor pré-selecionado, interações desmarcadas por padrão e divulgação comercial
  const [tiktokCreatorInfo, setTiktokCreatorInfo] = useState<TikTokCreatorInfo | null>(null);
  const [tiktokCreatorLoading, setTiktokCreatorLoading] = useState(false);
  const [tiktokPrivacy, setTiktokPrivacy] = useState<TikTokPrivacyLevel | ''>('');
  const [tiktokAllowComment, setTiktokAllowComment] = useState(false);
  const [tiktokAllowDuet, setTiktokAllowDuet] = useState(false);
  const [tiktokAllowStitch, setTiktokAllowStitch] = useState(false);
  const [tiktokCommercialToggle, setTiktokCommercialToggle] = useState(false);
  const [tiktokBrandOrganic, setTiktokBrandOrganic] = useState(false);
  const [tiktokBrandContent, setTiktokBrandContent] = useState(false);

  const [youtubePrivacy, setYoutubePrivacy] = useState<'public' | 'unlisted' | 'private'>('public');
  const [instagramShareToFeed, setInstagramShareToFeed] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);

  const [phase, setPhase] = useState<'idle' | 'staging' | 'tracking'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<PublishJobRecord | null>(null);

  const blobUrl = useMemo(
    () => (isOpen && videoBlob ? URL.createObjectURL(videoBlob) : null),
    [isOpen, videoBlob]
  );

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    sessionRunRef.current += 1;
    if (!isOpen) return;
    const loadedPresets = loadPublishPresets();
    setPublishPresets(loadedPresets);

    const pinnedChipsFallback = loadedPresets.hashtags
      .filter((h) => h.pinned)
      .map((h) => h.tag)
      .join(' ');
    const effectivePinnedBlock =
      loadedPresets.keepPinnedHashtagsActive &&
      (loadedPresets.pinnedHashtagsBlock || pinnedChipsFallback)
        ? loadedPresets.pinnedHashtagsBlock || pinnedChipsFallback
        : '';

    if (targetProvider) {
      setSelected([targetProvider]);
      setHashtags(effectivePinnedBlock || PROVIDER_THEME[targetProvider].defaultTags);
    } else {
      setSelected(connectedProviders.length > 0 ? [connectedProviders[0].provider] : []);
      setHashtags(effectivePinnedBlock || '#clips #gaming #viral');
    }
    const cleanDefault = defaultTitle.trim();
    if (targetProvider === 'youtube') {
      const ytTitle =
        cleanDefault && !/#shorts\b/i.test(cleanDefault)
          ? `${cleanDefault.slice(0, 91).trim()} #Shorts`
          : (cleanDefault || 'Clipe Viral #Shorts').slice(0, 100);
      setTitle(ytTitle);
    } else {
      setTitle(cleanDefault.slice(0, 100));
    }

    const autoPhrases = loadedPresets.captionPhrases
      .filter((p) => p.autoAppend && p.text.trim())
      .map((p) => p.text.trim());
    const initialCaption =
      autoPhrases.length > 0
        ? [cleanDefault, ...autoPhrases].filter(Boolean).join('\n')
        : cleanDefault;
    setCaption(initialCaption);
    setTiktokPrivacy('');
    setTiktokAllowComment(false);
    setTiktokAllowDuet(false);
    setTiktokAllowStitch(false);
    setTiktokCommercialToggle(false);
    setTiktokBrandOrganic(false);
    setTiktokBrandContent(false);
    setPhase('idle');
    setError(null);
    setJob(null);
  }, [isOpen, defaultTitle, targetProvider, connectedProviders]);

  // Consulta obrigatória a /v2/post/publish/creator_info/query/ ao abrir modal do TikTok conectado
  useEffect(() => {
    if (!isOpen || targetProvider !== 'tiktok' || !singleConfig?.account) {
      setTiktokCreatorInfo(null);
      return;
    }
    let cancelled = false;
    setTiktokCreatorLoading(true);
    fetch('/api/integrations/tiktok/creator-info', { cache: 'no-store' })
      .then((r) => r.json().catch(() => null))
      .then((data: { ok?: boolean; creatorInfo?: TikTokCreatorInfo } | null) => {
        if (cancelled) return;
        if (data?.ok && data.creatorInfo) {
          setTiktokCreatorInfo(data.creatorInfo);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTiktokCreatorLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, targetProvider, singleConfig?.account]);

  // Poll job status while pending or publishing
  useEffect(() => {
    if (!isOpen || !job) return;
    const isTerminal =
      job.targets.length > 0 &&
      job.targets.every((t) => t.status === 'published' || t.status === 'error');
    if (isTerminal) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/integrations/publish/${job.id}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job?: PublishJobRecord };
        if (data.job) setJob(data.job);
      } catch {
        // retry on next tick
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [isOpen, job]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeProviders = targetProvider ? [targetProvider] : selected;
  const previewSrc = blobUrl || previewUrl || videoUrl || '';
  const hasVideo = Boolean(videoBlob || videoUrl);
  const singleTheme = targetProvider ? PROVIDER_THEME[targetProvider] : null;
  const singleAccount = singleConfig?.account || null;

  const isTiktokTarget = activeProviders.includes('tiktok');
  const tiktokPrivacyOptions: TikTokPrivacyLevel[] =
    tiktokCreatorInfo?.privacyLevelOptions && tiktokCreatorInfo.privacyLevelOptions.length > 0
      ? tiktokCreatorInfo.privacyLevelOptions
      : ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];

  const tiktokCommercialInvalid =
    isTiktokTarget && tiktokCommercialToggle && !tiktokBrandOrganic && !tiktokBrandContent;
  const tiktokPrivacyInvalid =
    isTiktokTarget && (!tiktokPrivacy || (tiktokBrandContent && tiktokPrivacy === 'SELF_ONLY'));
  const tiktokDurationInvalid =
    isTiktokTarget &&
    durationSeconds != null &&
    tiktokCreatorInfo?.maxVideoPostDurationSec != null &&
    durationSeconds > tiktokCreatorInfo.maxVideoPostDurationSec;

  const canSubmit =
    (targetProvider
      ? Boolean(singleAccount) && hasVideo && phase !== 'staging'
      : connectedProviders.length > 0 && activeProviders.length > 0 && hasVideo && phase !== 'staging') &&
    !tiktokCommercialInvalid &&
    !tiktokPrivacyInvalid &&
    !tiktokDurationInvalid &&
    !tiktokCreatorLoading;

  const warnings: string[] = [];
  if (durationSeconds != null) {
    if (activeProviders.includes('instagram') && durationSeconds > 90) {
      warnings.push('Instagram Reels aceita até 90 segundos.');
    }
    if (activeProviders.includes('youtube') && durationSeconds > 180) {
      warnings.push('Vídeos acima de 3 minutos não entram como YouTube Shorts.');
    }
    if (durationSeconds > 0 && durationSeconds < 3) {
      warnings.push('Vídeos curtos exigem no mínimo 3 segundos.');
    }
  }
  if (!videoBlob && !cropConfig && hasVideo) {
    warnings.push(
      'Dica: o vídeo será formatado automaticamente em 9:16 (ou use o botão 9:16 do clipe para posicionar Webcam + Gameplay manualmente).'
    );
  }

  function toggleTag(rawTag: string) {
    const tag = ensureHashtagPrefix(rawTag);
    if (!tag) return;
    setHashtags((prev) => {
      const list = normalizeHashtagTokens(prev);
      const exists = list.some((t) => t.toLowerCase() === tag.toLowerCase());
      const next = exists
        ? list.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...list, tag];
      const formatted = next.join(' ');
      if (publishPresets.keepPinnedHashtagsActive) {
        setPublishPresets((curr) =>
          savePublishPresets({ ...curr, pinnedHashtagsBlock: formatted })
        );
      }
      return formatted;
    });
  }

  function applyCaptionPhrase(phraseText: string) {
    const clean = phraseText.trim();
    if (!clean) return;
    setCaption((prev) => {
      const trimmedPrev = prev.trim();
      if (!trimmedPrev) return clean;
      if (trimmedPrev.includes(clean)) {
        return trimmedPrev.replace(clean, '').replace(/\n{3,}/g, '\n\n').trim();
      }
      return `${trimmedPrev}\n${clean}`;
    });
  }

  function toggleProvider(provider: SocialProvider) {
    if (targetProvider) return;
    setSelected((prev) =>
      prev.includes(provider) ? prev.filter((p) => p !== provider) : [...prev, provider]
    );
  }

  async function handleDisconnectSingle() {
    if (!targetProvider) return;
    setDisconnecting(true);
    try {
      const res =
        targetProvider === 'instagram'
          ? await fetch('/api/auth/instagram/disconnect', { method: 'POST' })
          : await fetch(`/api/integrations/${targetProvider}`, { method: 'DELETE' });
      if (res.ok) {
        onRefreshProviders?.();
      }
    } finally {
      setDisconnecting(false);
    }
  }

  async function handlePublish(isRetry = false) {
    if (!canSubmit && !isRetry) return;
    const currentRun = sessionRunRef.current;
    const normalizedTagString = formatHashtagInputString(hashtags);
    if (normalizedTagString !== hashtags) {
      setHashtags(normalizedTagString);
    }
    setPublishPresets((curr) =>
      recordUsedPublishCaptionAndTags(curr, {
        caption,
        defaultClipTitle: defaultTitle,
        hashtagsRaw: normalizedTagString
      })
    );
    const clipLabel = title.trim() || caption.trim() || defaultTitle.trim() || 'Clipe Viral';
    const queueIdsByProvider: Partial<Record<SocialProvider, string>> = {};

    for (const provider of activeProviders) {
      const qId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${provider}`;
      queueIdsByProvider[provider] = qId;
      onEnqueueUpload?.({
        id: qId,
        provider,
        title: clipLabel,
        status: 'staging',
        createdAt: Date.now()
      });
    }

    setError(null);
    setPhase('staging');

    try {
      let stageRes: Response;
      if (videoBlob) {
        const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
        let uploadedBlobUrl: string | null = null;

        try {
          const cfgRes = await fetch('/api/integrations/media/blob-upload');
          const cfgJson = (await cfgRes.json().catch(() => ({}))) as { enabled?: boolean };
          if (cfgRes.ok && cfgJson.enabled) {
            const blobResult = await upload(
              `social-uploads/viral-radar-${Date.now()}.${ext}`,
              videoBlob,
              {
                access: 'public',
                handleUploadUrl: '/api/integrations/media/blob-upload',
                contentType: videoBlob.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm')
              }
            );
            uploadedBlobUrl = blobResult.url;
          }
        } catch {
          uploadedBlobUrl = null;
        }

        if (uploadedBlobUrl) {
          stageRes = await fetch('/api/integrations/media/stage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ blobUrl: uploadedBlobUrl }),
            signal: AbortSignal.timeout(120_000)
          });
        } else {
          const form = new FormData();
          form.append('video', videoBlob, `viral-radar-9x16.${ext}`);
          stageRes = await fetch('/api/integrations/media/stage', {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(120_000)
          });
        }
      } else {
        stageRes = await fetch('/api/integrations/media/stage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoUrl, cropConfig }),
          signal: AbortSignal.timeout(120_000)
        });
      }

      const stageJson = (await stageRes.json().catch(() => ({}))) as {
        media?: {
          id: string;
          publicUrl?: string;
          durationSeconds?: number | null;
          width?: number | null;
          height?: number | null;
        };
        error?: string;
      };
      if (!stageRes.ok || !stageJson.media?.id) {
        throw new Error(stageJson.error || 'Não foi possível preparar o vídeo para publicação.');
      }

      const tagArray = normalizeHashtagTokens(hashtags);
      const metadata: PublishMetadataByProvider = {};

      if (activeProviders.includes('tiktok')) {
        if (!tiktokPrivacy) {
          throw new Error('Selecione o nível de privacidade do TikTok antes de publicar.');
        }
        metadata.tiktok = {
          caption: caption.trim() || title.trim(),
          hashtags: tagArray,
          privacy: tiktokPrivacy,
          disableComment: tiktokCreatorInfo?.commentDisabled ? true : !tiktokAllowComment,
          disableDuet: tiktokCreatorInfo?.duetDisabled ? true : !tiktokAllowDuet,
          disableStitch: tiktokCreatorInfo?.stitchDisabled ? true : !tiktokAllowStitch,
          brandOrganicToggle: tiktokCommercialToggle && tiktokBrandOrganic,
          brandContentToggle: tiktokCommercialToggle && tiktokBrandContent
        };
      }
      if (activeProviders.includes('youtube')) {
        metadata.youtube = {
          title: (title.trim() || caption.trim() || 'Clipe Viral').slice(0, 100),
          description: `${caption.trim()}${tagArray.length ? `\n\n${tagArray.join(' ')}` : ''}`,
          tags: tagArray,
          privacy: youtubePrivacy
        };
      }
      if (activeProviders.includes('instagram')) {
        metadata.instagram = {
          caption: caption.trim() || title.trim(),
          hashtags: tagArray,
          shareToFeed: instagramShareToFeed
        };
      }

      const pubRes = await fetch('/api/integrations/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providers: activeProviders,
          stagedMediaId: stageJson.media.id,
          stagedMedia: stageJson.media,
          clipTitle: clipLabel,
          metadata
        }),
        signal: AbortSignal.timeout(60_000)
      });

      const pubJson = (await pubRes.json().catch(() => ({}))) as {
        job?: PublishJobRecord;
        error?: string;
      };
      if (!pubRes.ok || !pubJson.job) {
        throw new Error(pubJson.error || 'Falha ao iniciar publicação.');
      }

      for (const provider of activeProviders) {
        const qId = queueIdsByProvider[provider];
        if (qId) {
          onUpdateUpload?.(qId, {
            jobId: pubJson.job.id,
            status: 'publishing'
          });
        }
      }

      if (sessionRunRef.current === currentRun) {
        setJob(pubJson.job);
        setPhase('tracking');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao publicar clipe.';
      for (const provider of activeProviders) {
        const qId = queueIdsByProvider[provider];
        if (qId) {
          onUpdateUpload?.(qId, {
            status: 'error',
            errorMessage: msg
          });
        }
      }
      if (sessionRunRef.current === currentRun) {
        setError(msg);
        setPhase('idle');
      }
    }
  }

  const tagTokens = normalizeHashtagTokens(hashtags);
  const tagTokensLower = new Set(tagTokens.map((t) => t.toLowerCase()));

  const mergedTagChips = (() => {
    const map = new Map<string, { tag: string; pinned: boolean; isCustom: boolean }>();
    for (const item of publishPresets.hashtags) {
      map.set(item.tag.toLowerCase(), {
        tag: item.tag,
        pinned: item.pinned,
        isCustom: true
      });
    }
    if (singleTheme) {
      for (const qt of singleTheme.quickTags) {
        const norm = ensureHashtagPrefix(qt);
        if (norm && !map.has(norm.toLowerCase())) {
          map.set(norm.toLowerCase(), { tag: norm, pinned: false, isCustom: false });
        }
      }
    }
    return Array.from(map.values());
  })();

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121216] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-lg shadow-sm',
                singleTheme ? singleTheme.headerBadge : 'bg-[#9146ff]/20 text-[#b78bff]'
              )}
            >
              {targetProvider ? PROVIDER_ICON[targetProvider] : <Send className="h-4 w-4" />}
            </span>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                {targetProvider
                  ? `Publicar no ${PROVIDER_LABEL[targetProvider]}`
                  : 'Publicar Clipe'}
              </h3>
              <p className="font-mono text-[11px] text-zinc-400">
                {singleTheme ? singleTheme.subtitle : 'Selecione a conta de destino'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-[auto_1fr]">
          {/* Preview Column */}
          <div className="flex flex-col items-center gap-2">
            <div className="flex aspect-[9/16] max-h-72 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-black">
              {posterUrl && cropConfig ? (
                <img
                  src={posterUrl}
                  alt="Preview 9:16 personalizado"
                  className="h-full w-full object-cover"
                />
              ) : previewSrc ? (
                <video
                  key={previewSrc}
                  src={previewSrc}
                  controls
                  loop
                  muted
                  playsInline
                  className="h-full w-full object-contain"
                />
              ) : (
                <p className="px-4 text-center text-xs text-zinc-500">Preview indisponível</p>
              )}
            </div>
            <span className="rounded border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
              {cropConfig
                ? `✂️ Corte 9:16 (${cropConfig.layoutMode === 'split' ? 'Webcam + Game' : 'Tela Cheia'})`
                : videoBlob
                  ? `9:16 MP4 · ${(videoBlob.size / (1024 * 1024)).toFixed(1)} MB`
                  : durationSeconds != null
                    ? `Clipe 9:16 auto · ${Math.round(durationSeconds)}s`
                    : 'Clipe selecionado'}
            </span>
          </div>

          {/* Form / Job Tracking Column */}
          <div className="space-y-4">
            {phase === 'tracking' && job ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Status da Publicação
                  </h4>
                  <span className="font-mono text-[11px] text-zinc-500">{job.id}</span>
                </div>

                <div className="space-y-2.5">
                  {job.targets.map((target) => {
                    const badge = STATUS_BADGE[target.status];
                    return (
                      <div
                        key={target.provider}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="text-zinc-200">{PROVIDER_ICON[target.provider]}</span>
                            <div>
                              <p className="text-xs font-semibold text-zinc-100">
                                {PROVIDER_LABEL[target.provider]}
                              </p>
                              <p className="font-mono text-[11px] text-zinc-400">
                                {target.handle}
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                              badge.className
                            )}
                          >
                            {badge.icon}
                            {badge.label}
                          </span>
                        </div>

                        {target.externalUrl && (
                          <a
                            href={target.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                          >
                            Abrir publicação no {PROVIDER_LABEL[target.provider]}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}

                        {target.errorMessage && (
                          <p className="mt-2 text-xs text-red-300">{target.errorMessage}</p>
                        )}

                        {target.provider === 'tiktok' && target.status === 'published' && (
                          <p className="mt-2 text-[11px] text-zinc-400">
                            O TikTok pode levar alguns minutos para processar o vídeo antes que ele apareça no seu perfil.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Botões de ação rápida para não travar o clipador */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {job.targets.some(
                    (t) => t.status === 'pending' || t.status === 'publishing'
                  ) && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 cursor-pointer"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Continuar clipando em 2º plano
                    </button>
                  )}

                  {job.targets.some((t) => t.status === 'error') && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handlePublish(true)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-white cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Tentar novamente
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPhase('idle');
                          setJob(null);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] cursor-pointer"
                      >
                        Editar opções
                      </button>
                    </>
                  )}

                  {job.targets.every((t) => t.status === 'published') && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 cursor-pointer"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Publicar próximo clipe
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Single-Platform Account Header OR Multi-Platform Selector */}
                {targetProvider && singleTheme ? (
                  singleAccount ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {singleAccount.avatarUrl ? (
                          <img
                            src={singleAccount.avatarUrl}
                            alt={singleAccount.displayName}
                            className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/15"
                          />
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-zinc-200">
                            {PROVIDER_ICON[targetProvider]}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-emerald-300">
                            Conectado como {singleAccount.handle}
                          </p>
                          <p className="truncate text-[11px] text-zinc-400">
                            {singleAccount.displayName}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleDisconnectSingle}
                        disabled={disconnecting || phase === 'staging'}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
                      >
                        {disconnecting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Unlink className="h-3 w-3" />
                        )}
                        Desconectar
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3.5 text-xs text-zinc-200">
                      <p className="font-semibold text-amber-200">
                        Conecte sua conta do {PROVIDER_LABEL[targetProvider]}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        Autorize o acesso via OAuth 2.0 oficial para publicar apenas no{' '}
                        {PROVIDER_LABEL[targetProvider]}.
                      </p>
                      {singleConfig && !singleConfig.configured && singleConfig.missingEnvVars.length > 0 && (
                        <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] text-amber-200">
                          Variáveis pendentes: {singleConfig.missingEnvVars.join(', ')}
                        </p>
                      )}
                      <a
                        href={singleTheme.connectHref}
                        className={cn(
                          'mt-3 inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs transition',
                          singleTheme.submitBtn
                        )}
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Conectar {PROVIDER_LABEL[targetProvider]}
                      </a>
                    </div>
                  )
                ) : connectedProviders.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-4 text-sm text-amber-200">
                    <p className="font-semibold">Nenhuma conta social conectada ainda</p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenIntegrations();
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Ir para Integrações
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="mb-2 block text-xs font-medium text-zinc-300">
                      Conta de destino
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {connectedProviders.map((p) => {
                        const active = selected.includes(p.provider);
                        return (
                          <button
                            key={p.provider}
                            type="button"
                            onClick={() => toggleProvider(p.provider)}
                            className={cn(
                              'flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition',
                              active
                                ? 'border-purple-500/60 bg-purple-500/15 text-zinc-100'
                                : 'border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:bg-white/[0.04]'
                            )}
                          >
                            {PROVIDER_ICON[p.provider]}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium">{p.label}</p>
                              <p className="truncate font-mono text-[10px] opacity-75">
                                {p.account?.handle}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* YouTube Title */}
                {activeProviders.includes('youtube') && (
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-300">
                      <span>Título do Short</span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {title.length}/100
                      </span>
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Jogada absurda ao vivo! #Shorts"
                      className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-red-500/60"
                    />
                  </div>
                )}

                {/* Caption / Description + Frases Fixas e Recentes */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      {targetProvider === 'youtube' ? 'Descrição do Short' : 'Legenda'}
                    </label>
                    <div className="flex items-center gap-2">
                      {caption.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setPublishPresets((curr) =>
                              upsertSavedCaptionPhrase(curr, caption, { pin: true })
                            )
                          }
                          title="Salvar texto atual da legenda como frase fixa para 1 clique"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 hover:text-white cursor-pointer"
                        >
                          <Pin className="h-2.5 w-2.5" />
                          Fixar frase
                        </button>
                      )}
                      <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                        {caption.length}/2200
                      </span>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={2200}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Escreva a legenda do clipe..."
                    className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-purple-500/60"
                  />

                  {/* Frases Fixas e Recentes para inserir com 1 clique */}
                  <div className="rounded-xl border border-white/[0.06] bg-[#090D0C]/90 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300">
                        <Pin className="h-3 w-3 text-emerald-400" />
                        Frases fixas &amp; recentes
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        1 clique insere · <strong className="text-emerald-300">Auto</strong> entra em todo clipe
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={160}
                        value={newPhraseDraft}
                        onChange={(e) => setNewPhraseDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!newPhraseDraft.trim()) return;
                            const text = newPhraseDraft.trim();
                            setPublishPresets((curr) =>
                              upsertSavedCaptionPhrase(curr, text, { pin: true })
                            );
                            applyCaptionPhrase(text);
                            setNewPhraseDraft('');
                          }
                        }}
                        placeholder="Salvar frase fixa (ex: Segue pra mais cortes! 🔥)..."
                        className="h-7 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0b0b0f] px-2.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-emerald-400/45"
                      />
                      <button
                        type="button"
                        disabled={!newPhraseDraft.trim()}
                        onClick={() => {
                          const text = newPhraseDraft.trim();
                          if (!text) return;
                          setPublishPresets((curr) =>
                            upsertSavedCaptionPhrase(curr, text, { pin: true })
                          );
                          applyCaptionPhrase(text);
                          setNewPhraseDraft('');
                        }}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Fixar
                      </button>
                    </div>

                    {publishPresets.captionPhrases.length > 0 && (
                      <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto [scrollbar-width:thin]">
                        {publishPresets.captionPhrases.map((phr) => {
                          const isApplied = caption.includes(phr.text);
                          return (
                            <div
                              key={phr.id}
                              className={cn(
                                'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] transition',
                                isApplied
                                  ? 'border-violet-400/45 bg-violet-500/18 text-violet-100'
                                  : phr.pinned
                                    ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-100'
                                    : 'border-white/[0.08] bg-zinc-900/90 text-zinc-300'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => applyCaptionPhrase(phr.text)}
                                title="Clique para inserir/remover da legenda"
                                className="max-w-[190px] truncate font-medium hover:text-white cursor-pointer"
                              >
                                {phr.text}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPublishPresets((curr) =>
                                    savePublishPresets({
                                      ...curr,
                                      captionPhrases: curr.captionPhrases.map((item) =>
                                        item.id === phr.id
                                          ? {
                                              ...item,
                                              pinned: true,
                                              autoAppend: !item.autoAppend
                                            }
                                          : item
                                      )
                                    })
                                  )
                                }
                                title="Incluir automaticamente na legenda dos próximos clipes"
                                className={cn(
                                  'rounded px-1 text-[9px] font-semibold transition cursor-pointer',
                                  phr.autoAppend
                                    ? 'bg-emerald-400/25 text-emerald-200'
                                    : 'bg-white/[0.05] text-zinc-400 hover:text-emerald-300'
                                )}
                              >
                                Auto
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPublishPresets((curr) =>
                                    savePublishPresets({
                                      ...curr,
                                      captionPhrases: curr.captionPhrases.filter(
                                        (item) => item.id !== phr.id
                                      )
                                    })
                                  )
                                }
                                title="Excluir frase"
                                className="text-zinc-500 hover:text-rose-300 cursor-pointer"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Hashtags Inteligentes (Auto-# sem precisar digitar '#' + Fixas e Recentes) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                      <Hash className="h-3.5 w-3.5 text-violet-400" />
                      <span>Hashtags</span>
                      <span className="text-[10px] font-normal text-zinc-500">
                        (não precisa digitar #)
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        const formatted = formatHashtagInputString(hashtags);
                        setHashtags(formatted);
                        setPublishPresets((curr) => {
                          const nextActive = !curr.keepPinnedHashtagsActive;
                          return savePublishPresets({
                            ...curr,
                            keepPinnedHashtagsActive: nextActive,
                            pinnedHashtagsBlock: nextActive ? formatted : curr.pinnedHashtagsBlock
                          });
                        });
                      }}
                      title="Quando ativo, mantém suas hashtags atuais já preenchidas em todos os próximos clipes"
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition cursor-pointer',
                        publishPresets.keepPinnedHashtagsActive
                          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                      )}
                    >
                      <Pin className="h-2.5 w-2.5" />
                      {publishPresets.keepPinnedHashtagsActive
                        ? 'Fixas nos próximos envios'
                        : 'Fixar estas hashtags'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => {
                      const rawVal = e.target.value;
                      // Quando o usuário digita espaço ou vírgula, adiciona '#' automaticamente em todas as palavras!
                      const nextVal = /[\s,;]$/.test(rawVal)
                        ? formatHashtagInputString(rawVal, true)
                        : rawVal;
                      setHashtags(nextVal);
                      if (publishPresets.keepPinnedHashtagsActive) {
                        setPublishPresets((curr) =>
                          savePublishPresets({
                            ...curr,
                            pinnedHashtagsBlock: formatHashtagInputString(nextVal)
                          })
                        );
                      }
                    }}
                    onBlur={() => {
                      const formatted = formatHashtagInputString(hashtags);
                      setHashtags(formatted);
                      if (publishPresets.keepPinnedHashtagsActive) {
                        setPublishPresets((curr) =>
                          savePublishPresets({
                            ...curr,
                            pinnedHashtagsBlock: formatted
                          })
                        );
                      }
                    }}
                    placeholder="Digite só as palavras: gaules cortes viral (o # entra sozinho)"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-purple-500/60"
                  />

                  {/* Adicionar nova tag fixa em 1 clique sem '#' */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={45}
                      value={newTagDraft}
                      onChange={(e) => setNewTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const tokens = normalizeHashtagTokens(newTagDraft);
                          if (tokens.length === 0) return;
                          let nextPresets = publishPresets;
                          for (const tk of tokens) {
                            nextPresets = upsertSavedHashtagChip(nextPresets, tk, true);
                          }
                          setPublishPresets(nextPresets);
                          const merged = normalizeHashtagTokens(`${hashtags} ${tokens.join(' ')}`).join(' ');
                          setHashtags(merged);
                          if (nextPresets.keepPinnedHashtagsActive) {
                            setPublishPresets(
                              savePublishPresets({ ...nextPresets, pinnedHashtagsBlock: merged })
                            );
                          }
                          setNewTagDraft('');
                        }
                      }}
                      placeholder="Criar botão de tag fixa sem # (ex: kickbrasil gaules)..."
                      className="h-7 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0b0b0f] px-2.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-violet-400/50"
                    />
                    <button
                      type="button"
                      disabled={!newTagDraft.trim()}
                      onClick={() => {
                        const tokens = normalizeHashtagTokens(newTagDraft);
                        if (tokens.length === 0) return;
                        let nextPresets = publishPresets;
                        for (const tk of tokens) {
                          nextPresets = upsertSavedHashtagChip(nextPresets, tk, true);
                        }
                        const merged = normalizeHashtagTokens(`${hashtags} ${tokens.join(' ')}`).join(' ');
                        setHashtags(merged);
                        setPublishPresets(
                          nextPresets.keepPinnedHashtagsActive
                            ? savePublishPresets({ ...nextPresets, pinnedHashtagsBlock: merged })
                            : nextPresets
                        );
                        setNewTagDraft('');
                      }}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/20 px-2.5 text-[11px] font-medium text-violet-200 transition hover:bg-[#7C3AED] hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Fixar tag
                    </button>
                  </div>

                  {/* Chips de Hashtags Fixas + Recentes (1 clique ativa/desativa) */}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {mergedTagChips.map((item) => {
                      const active = tagTokensLower.has(item.tag.toLowerCase());
                      return (
                        <div
                          key={item.tag}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition',
                            active
                              ? 'border-purple-400/50 bg-purple-500/20 text-purple-100'
                              : item.pinned
                                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200/90 hover:border-emerald-400/45'
                                : 'border-white/[0.08] bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => toggleTag(item.tag)}
                            className="cursor-pointer"
                          >
                            {item.tag}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPublishPresets((curr) =>
                                upsertSavedHashtagChip(curr, item.tag, !item.pinned)
                              )
                            }
                            title={item.pinned ? 'Tag fixa (clique p/ desafixar)' : 'Fixar esta tag'}
                            className={cn(
                              'cursor-pointer transition',
                              item.pinned
                                ? 'text-emerald-300 hover:text-white'
                                : 'text-zinc-500 hover:text-emerald-300'
                            )}
                          >
                            <Pin className="h-2.5 w-2.5" />
                          </button>
                          {item.isCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                setPublishPresets((curr) =>
                                  savePublishPresets({
                                    ...curr,
                                    hashtags: curr.hashtags.filter(
                                      (h) => h.tag.toLowerCase() !== item.tag.toLowerCase()
                                    )
                                  })
                                )
                              }
                              title="Remover tag salva"
                              className="text-zinc-500 hover:text-rose-300 cursor-pointer"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Platform Specific Options */}
                {activeProviders.includes('tiktok') && singleAccount && (
                  <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0b0b0f]/80 p-3.5">
                    {/* 1. Privacy Level (sem pré-seleção automática - exigência de auditoria TikTok) */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                        Quem pode assistir a este vídeo *
                      </label>
                      <select
                        value={tiktokPrivacy}
                        onChange={(e) =>
                          setTiktokPrivacy(e.target.value as TikTokPrivacyLevel | '')
                        }
                        disabled={tiktokCreatorLoading}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#121216] px-3 py-2 text-xs text-zinc-200 outline-none focus:border-cyan-400/50"
                      >
                        <option value="">
                          {tiktokCreatorLoading
                            ? 'Carregando opções da conta...'
                            : 'Selecione a privacidade...'}
                        </option>
                        {tiktokPrivacyOptions.map((opt) => {
                          const disabledByBranded =
                            tiktokCommercialToggle && tiktokBrandContent && opt === 'SELF_ONLY';
                          return (
                            <option key={opt} value={opt} disabled={disabledByBranded}>
                              {TIKTOK_PRIVACY_LABELS[opt] || opt}
                              {disabledByBranded ? ' (indisponível para conteúdo de marca)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* 2. Interaction Toggles (desmarcados por padrão - exigência de auditoria TikTok) */}
                    <div>
                      <span className="mb-1.5 block text-[11px] font-medium text-zinc-300">
                        Permitir que os usuários:
                      </span>
                      <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                        <label
                          className={cn(
                            'inline-flex items-center gap-1.5 cursor-pointer',
                            tiktokCreatorInfo?.commentDisabled && 'cursor-not-allowed opacity-45'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={
                              tiktokCreatorInfo?.commentDisabled ? false : tiktokAllowComment
                            }
                            disabled={Boolean(tiktokCreatorInfo?.commentDisabled)}
                            onChange={(e) => setTiktokAllowComment(e.target.checked)}
                            className="rounded border-white/20 bg-zinc-900 accent-cyan-400"
                          />
                          Comentário
                        </label>

                        <label
                          className={cn(
                            'inline-flex items-center gap-1.5 cursor-pointer',
                            tiktokCreatorInfo?.duetDisabled && 'cursor-not-allowed opacity-45'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={tiktokCreatorInfo?.duetDisabled ? false : tiktokAllowDuet}
                            disabled={Boolean(tiktokCreatorInfo?.duetDisabled)}
                            onChange={(e) => setTiktokAllowDuet(e.target.checked)}
                            className="rounded border-white/20 bg-zinc-900 accent-cyan-400"
                          />
                          Dueto
                        </label>

                        <label
                          className={cn(
                            'inline-flex items-center gap-1.5 cursor-pointer',
                            tiktokCreatorInfo?.stitchDisabled && 'cursor-not-allowed opacity-45'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={tiktokCreatorInfo?.stitchDisabled ? false : tiktokAllowStitch}
                            disabled={Boolean(tiktokCreatorInfo?.stitchDisabled)}
                            onChange={(e) => setTiktokAllowStitch(e.target.checked)}
                            className="rounded border-white/20 bg-zinc-900 accent-cyan-400"
                          />
                          Costura (Stitch)
                        </label>
                      </div>
                    </div>

                    {/* 3. Commercial Content Disclosure (exigência de auditoria TikTok) */}
                    <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                      <label className="flex items-center justify-between gap-2 text-xs font-medium text-zinc-200 cursor-pointer">
                        <span>Divulgar conteúdo comercial</span>
                        <input
                          type="checkbox"
                          checked={tiktokCommercialToggle}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setTiktokCommercialToggle(checked);
                            if (!checked) {
                              setTiktokBrandOrganic(false);
                              setTiktokBrandContent(false);
                            }
                          }}
                          className="h-4 w-4 rounded border-white/20 bg-zinc-900 accent-cyan-400"
                        />
                      </label>

                      {tiktokCommercialToggle && (
                        <div className="space-y-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11px] text-zinc-300">
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={tiktokBrandOrganic}
                              onChange={(e) => setTiktokBrandOrganic(e.target.checked)}
                              className="mt-0.5 rounded border-white/20 bg-zinc-900 accent-cyan-400"
                            />
                            <span>
                              <strong className="text-zinc-100">Sua marca:</strong> você está promovendo a si mesmo ou seu próprio negócio (marcado como Conteúdo Promocional).
                            </span>
                          </label>

                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={tiktokBrandContent}
                              onChange={(e) => {
                                const next = e.target.checked;
                                setTiktokBrandContent(next);
                                if (next && tiktokPrivacy === 'SELF_ONLY') {
                                  setTiktokPrivacy('');
                                }
                              }}
                              className="mt-0.5 rounded border-white/20 bg-zinc-900 accent-cyan-400"
                            />
                            <span>
                              <strong className="text-zinc-100">Conteúdo de marca:</strong> você está promovendo outra marca ou um terceiro (marcado como Parceria Paga).
                            </span>
                          </label>

                          {tiktokCommercialInvalid && (
                            <p className="text-[10px] text-amber-300">
                              Selecione pelo menos uma das opções acima para continuar.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 4. Consentimento de Uso de Música do TikTok */}
                    <p className="border-t border-white/[0.06] pt-2 text-[11px] leading-relaxed text-zinc-400">
                      {tiktokCommercialToggle && tiktokBrandContent
                        ? 'Ao publicar, você concorda com a Política de Conteúdo de Marca e com a Confirmação de Uso de Música do TikTok.'
                        : 'Ao publicar, você concorda com a Confirmação de Uso de Música do TikTok.'}
                    </p>
                  </div>
                )}

                {activeProviders.includes('youtube') && (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                      Visibilidade no YouTube Shorts
                    </label>
                    <select
                      value={youtubePrivacy}
                      onChange={(e) =>
                        setYoutubePrivacy(e.target.value as 'public' | 'unlisted' | 'private')
                      }
                      className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-200 outline-none"
                    >
                      <option value="public">Público</option>
                      <option value="unlisted">Não listado</option>
                      <option value="private">Privado</option>
                    </select>
                  </div>
                )}

                {activeProviders.includes('instagram') && (
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={instagramShareToFeed}
                      onChange={(e) => setInstagramShareToFeed(e.target.checked)}
                      className="rounded border-white/20 bg-zinc-900 accent-purple-500"
                    />
                    Compartilhar Reel também no Feed do Instagram
                  </label>
                )}

                {/* Warnings */}
                {warnings.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-200/90">
                    {warnings.map((w) => (
                      <p key={w}>• {w}</p>
                    ))}
                  </div>
                )}

                {/* Error */}
                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Submit Button inside right column (matching InstagramPublishModal) */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => void handlePublish(false)}
                    disabled={!canSubmit}
                    className={cn(
                      'inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs transition disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer',
                      singleTheme
                        ? singleTheme.submitBtn
                        : 'bg-gradient-to-r from-[#9146ff] to-[#6d28d9] font-semibold text-white hover:brightness-110'
                    )}
                  >
                    {phase === 'staging' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparando e enviando MP4...
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        {targetProvider
                          ? `Publicar no ${PROVIDER_LABEL[targetProvider]}`
                          : `Publicar em ${activeProviders.length} ${
                              activeProviders.length === 1 ? 'conta' : 'contas'
                            }`}
                      </>
                    )}
                  </button>

                  {phase === 'staging' && (
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-purple-500/35 bg-purple-500/10 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/20 cursor-pointer"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Enviar em 2º plano e continuar clipando
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
