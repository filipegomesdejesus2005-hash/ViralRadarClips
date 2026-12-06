'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { upload } from '@vercel/blob/client';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  Send,
  X
} from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type {
  ProviderConfigStatus,
  PublishJobRecord,
  PublishMetadataByProvider,
  PublishTargetState,
  SocialProvider
} from '@/lib/integrations/types';

export interface SocialPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  providers: ProviderConfigStatus[];
  onOpenIntegrations: () => void;
  videoBlob?: Blob | null;
  videoUrl?: string;
  previewUrl?: string;
  defaultTitle?: string;
  durationSeconds?: number | null;
}

const PROVIDER_ICON: Record<SocialProvider, React.ReactNode> = {
  tiktok: <SiTiktok className="h-4 w-4" />,
  youtube: <SiYoutube className="h-4 w-4" />,
  instagram: <SiInstagram className="h-4 w-4" />
};

const PROVIDER_LABEL: Record<SocialProvider, string> = {
  tiktok: 'TikTok',
  youtube: 'YouTube Shorts',
  instagram: 'Instagram Reels'
};

const STATUS_BADGE: Record<
  PublishTargetState,
  { label: string; className: string; icon: React.ReactNode }
> = {
  pending: {
    label: 'Pendente',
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
  onOpenIntegrations,
  videoBlob = null,
  videoUrl,
  previewUrl,
  defaultTitle = '',
  durationSeconds = null
}: SocialPublishModalProps) {
  const connectedProviders = useMemo(
    () => providers.filter((p) => Boolean(p.account)),
    [providers]
  );

  const [selected, setSelected] = useState<SocialProvider[]>([]);
  const [title, setTitle] = useState(defaultTitle);
  const [caption, setCaption] = useState(defaultTitle);
  const [hashtags, setHashtags] = useState('#clips #gaming #viral');
  const [tiktokPrivacy, setTiktokPrivacy] = useState<
    'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'SELF_ONLY'
  >('PUBLIC_TO_EVERYONE');
  const [youtubePrivacy, setYoutubePrivacy] = useState<'public' | 'unlisted' | 'private'>('public');
  const [instagramShareToFeed, setInstagramShareToFeed] = useState(true);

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
    if (!isOpen) return;
    setSelected(connectedProviders.map((p) => p.provider));
    setTitle(defaultTitle.slice(0, 100));
    setCaption(defaultTitle);
    setHashtags('#clips #gaming #viral');
    setPhase('idle');
    setError(null);
    setJob(null);
  }, [isOpen, defaultTitle, connectedProviders]);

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
      if (e.key === 'Escape' && phase !== 'staging') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, phase]);

  if (!isOpen) return null;

  const previewSrc = blobUrl || previewUrl || videoUrl || '';
  const hasVideo = Boolean(videoBlob || videoUrl);

  // Client-side pre-flight validation warnings
  const warnings: string[] = [];
  if (durationSeconds != null) {
    if (selected.includes('instagram') && durationSeconds > 90) {
      warnings.push('Instagram Reels aceita até 90 segundos.');
    }
    if (selected.includes('youtube') && durationSeconds > 180) {
      warnings.push('Vídeos acima de 3 minutos não entram como YouTube Shorts.');
    }
    if (durationSeconds < 3) {
      warnings.push('TikTok e Instagram exigem vídeos com no mínimo 3 segundos.');
    }
  }
  if (!videoBlob && selected.length > 0) {
    warnings.push(
      'Dica: para melhor alcance em Shorts/Reels/TikTok, use o Editor Vertical 9:16 antes de publicar.'
    );
  }

  function toggleProvider(provider: SocialProvider) {
    setSelected((prev) =>
      prev.includes(provider) ? prev.filter((p) => p !== provider) : [...prev, provider]
    );
  }

  async function handlePublish() {
    if (!hasVideo || selected.length === 0 || phase === 'staging') return;
    setError(null);
    setPhase('staging');

    try {
      // 1. Stage video: upload direto do navegador para o Vercel Blob (sem limite de 4.5 MB),
      // com fallback automático para multipart local quando Vercel Blob não estiver ativo.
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
            body: JSON.stringify({ blobUrl: uploadedBlobUrl })
          });
        } else {
          const form = new FormData();
          form.append('video', videoBlob, `viral-radar-9x16.${ext}`);
          stageRes = await fetch('/api/integrations/media/stage', {
            method: 'POST',
            body: form
          });
        }
      } else {
        stageRes = await fetch('/api/integrations/media/stage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoUrl })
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

      // 2. Start async publish job
      const tagArray = hashtags.split(/\s+/).filter(Boolean);
      const metadata: PublishMetadataByProvider = {};

      if (selected.includes('tiktok')) {
        metadata.tiktok = {
          caption: caption.trim() || title.trim(),
          hashtags: tagArray,
          privacy: tiktokPrivacy
        };
      }
      if (selected.includes('youtube')) {
        metadata.youtube = {
          title: (title.trim() || caption.trim() || 'Clipe Viral').slice(0, 100),
          description: `${caption.trim()}${tagArray.length ? `\n\n${tagArray.join(' ')}` : ''}`,
          tags: tagArray,
          privacy: youtubePrivacy
        };
      }
      if (selected.includes('instagram')) {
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
          providers: selected,
          stagedMediaId: stageJson.media.id,
          stagedMedia: stageJson.media,
          clipTitle: title.trim() || caption.trim() || 'Clipe Viral',
          metadata
        })
      });

      const pubJson = (await pubRes.json().catch(() => ({}))) as {
        job?: PublishJobRecord;
        error?: string;
      };
      if (!pubRes.ok || !pubJson.job) {
        throw new Error(pubJson.error || 'Falha ao iniciar publicação.');
      }

      setJob(pubJson.job);
      setPhase('tracking');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao publicar clipe.');
      setPhase('idle');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121216] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9146ff]/20 text-[#b78bff]">
              <Send className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Publicar Clipe nas Redes Conectadas
              </h3>
              <p className="text-xs text-zinc-400">
                TikTok, YouTube Shorts e Instagram Reels via OAuth oficial
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'staging'}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-12">
          {/* Preview Column */}
          <div className="space-y-3 md:col-span-4">
            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-black aspect-[9/16] max-h-[340px] mx-auto flex items-center justify-center">
              {previewSrc ? (
                <video
                  src={previewSrc}
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                />
              ) : (
                <p className="px-4 text-center text-xs text-zinc-500">Preview indisponível</p>
              )}
            </div>
            {durationSeconds != null && (
              <p className="text-center font-mono text-[11px] text-zinc-400">
                Duração estimada: {Math.round(durationSeconds)}s
              </p>
            )}
          </div>

          {/* Form / Job Tracking Column */}
          <div className="space-y-4 md:col-span-8">
            {connectedProviders.length === 0 ? (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-4 text-sm text-amber-200">
                <p className="font-semibold">Nenhuma conta social conectada ainda</p>
                <p className="mt-1 text-xs text-amber-200/80">
                  Conecte sua conta de TikTok, YouTube ou Instagram na aba Integrações para
                  publicar clipes diretamente daqui.
                </p>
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
            ) : phase === 'tracking' && job ? (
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
                            className="mt-2 inline-flex items-center gap-1 text-xs text-purple-300 hover:text-purple-200"
                          >
                            Ver publicação
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}

                        {target.errorMessage && (
                          <p className="mt-2 text-xs text-red-300">{target.errorMessage}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                {/* Account Selection */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-300">
                      Contas de destino
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenIntegrations();
                      }}
                      className="text-[11px] text-purple-300 hover:text-purple-200"
                    >
                      Gerenciar contas
                    </button>
                  </div>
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

                {/* YouTube Title */}
                {selected.includes('youtube') && (
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-300">
                      <span>Título (YouTube Shorts)</span>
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
                      className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-purple-500/60"
                    />
                  </div>
                )}

                {/* Caption / Description */}
                <div>
                  <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-300">
                    <span>Legenda / Descrição</span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      {caption.length}/2200
                    </span>
                  </label>
                  <textarea
                    rows={3}
                    maxLength={2200}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Escreva a legenda do clipe..."
                    className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-purple-500/60"
                  />
                </div>

                {/* Hashtags */}
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Hashtags
                  </label>
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#twitch #kick #clips #viral"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-purple-500/60"
                  />
                </div>

                {/* Platform Specific Options */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {selected.includes('tiktok') && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                        Privacidade TikTok
                      </label>
                      <select
                        value={tiktokPrivacy}
                        onChange={(e) =>
                          setTiktokPrivacy(
                            e.target.value as
                              | 'PUBLIC_TO_EVERYONE'
                              | 'MUTUAL_FOLLOW_FRIENDS'
                              | 'SELF_ONLY'
                          )
                        }
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 py-2 text-xs text-zinc-200 outline-none"
                      >
                        <option value="PUBLIC_TO_EVERYONE">Público</option>
                        <option value="MUTUAL_FOLLOW_FRIENDS">Amigos</option>
                        <option value="SELF_ONLY">Somente eu</option>
                      </select>
                    </div>
                  )}

                  {selected.includes('youtube') && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                        Visibilidade YouTube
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
                </div>

                {selected.includes('instagram') && (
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
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'staging'}
            className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] disabled:opacity-40"
          >
            {phase === 'tracking' ? 'Fechar' : 'Cancelar'}
          </button>

          {connectedProviders.length > 0 && phase !== 'tracking' && (
            <button
              type="button"
              onClick={handlePublish}
              disabled={!hasVideo || selected.length === 0 || phase === 'staging'}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#9146ff] to-[#6d28d9] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(145,70,255,0.35)] transition hover:brightness-110 disabled:opacity-40"
            >
              {phase === 'staging' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Preparando vídeo MP4...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Publicar em {selected.length}{' '}
                  {selected.length === 1 ? 'conta' : 'contas'}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
