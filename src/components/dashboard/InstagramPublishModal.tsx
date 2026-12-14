'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RotateCcw,
  Send,
  Unlink,
  X,
  Zap
} from 'lucide-react';
import { SiInstagram } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { BackgroundUploadItem } from './PublishQueueDock';
import type { VerticalCropConfig } from '@/lib/integrations/types';

export interface InstagramPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoBlob: Blob | null;
  videoUrl?: string;
  previewUrl?: string;
  posterUrl?: string | null;
  cropConfig?: VerticalCropConfig | null;
  defaultTitle?: string;
  durationSeconds?: number | null;
  onConnectionChanged?: () => void;
  onEnqueueUpload?: (item: BackgroundUploadItem) => void;
  onUpdateUpload?: (id: string, patch: Partial<BackgroundUploadItem>) => void;
}

interface IgAuthStatus {
  connected: boolean;
  configured: boolean;
  missingEnvVars: string[];
  igUserId: string | null;
  username: string | null;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

const CAPTION_LIMIT = 2200;
const QUICK_TAGS = ['#reels', '#clips', '#gaming', '#viral', '#fyp'];

type PublishState =
  | { kind: 'idle' }
  | { kind: 'uploading'; stepLabel: string }
  | {
      kind: 'success';
      mediaId: string;
      permalink: string | null;
      username: string | null;
    }
  | { kind: 'error'; message: string };

export function InstagramPublishModal({
  isOpen,
  onClose,
  videoBlob,
  videoUrl,
  previewUrl,
  posterUrl = null,
  cropConfig = null,
  defaultTitle = '',
  durationSeconds = null,
  onConnectionChanged,
  onEnqueueUpload,
  onUpdateUpload
}: InstagramPublishModalProps) {
  const sessionRunRef = useRef(0);
  const [caption, setCaption] = useState(defaultTitle);
  const [hashtags, setHashtags] = useState('#reels #clips #viral');
  const [shareToFeed, setShareToFeed] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [igAuth, setIgAuth] = useState<IgAuthStatus | null>(null);
  const [publishState, setPublishState] = useState<PublishState>({ kind: 'idle' });

  const loadInstagramStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/instagram/status', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as IgAuthStatus | null;
      if (data) {
        setIgAuth(data);
      }
    } catch {
      // ignore transient error
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    sessionRunRef.current += 1;
    if (!isOpen) return;
    setCaption(defaultTitle);
    setHashtags('#reels #clips #viral');
    setShareToFeed(true);
    setPublishState({ kind: 'idle' });
    void loadInstagramStatus();
  }, [isOpen, defaultTitle, videoBlob, videoUrl, loadInstagramStatus]);

  const blobUrl = useMemo(
    () => (isOpen && videoBlob ? URL.createObjectURL(videoBlob) : null),
    [isOpen, videoBlob]
  );

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  const isBusy = publishState.kind === 'uploading';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const previewSrc = blobUrl || previewUrl || videoUrl || '';
  const tagList = hashtags.split(/\s+/).filter(Boolean);
  const fullCaptionLength = (
    caption.trim() + (tagList.length ? `\n\n${tagList.join(' ')}` : '')
  ).length;
  const overLimit = fullCaptionLength > CAPTION_LIMIT;
  const overDuration = durationSeconds != null && durationSeconds > 90;
  const underDuration = durationSeconds != null && durationSeconds > 0 && durationSeconds < 3;
  const hasVideo = Boolean(videoBlob || videoUrl);

  function toggleTag(tag: string) {
    setHashtags((prev) => {
      const list = prev.split(/\s+/).filter(Boolean);
      const next = list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag];
      return next.join(' ');
    });
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      const res = await fetch('/api/auth/instagram/disconnect', { method: 'POST' });
      if (res.ok) {
        await loadInstagramStatus();
        onConnectionChanged?.();
      }
    } finally {
      setDisconnecting(false);
    }
  }

  async function handlePublishReel() {
    if (!hasVideo || overLimit || overDuration || underDuration || isBusy || !igAuth?.connected) {
      return;
    }

    const currentRun = sessionRunRef.current;
    const clipLabel = caption.trim() || defaultTitle.trim() || 'Reel Viral';
    const queueId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_instagram`;
    onEnqueueUpload?.({
      id: queueId,
      provider: 'instagram',
      title: clipLabel,
      status: 'publishing',
      createdAt: Date.now()
    });

    setPublishState({
      kind: 'uploading',
      stepLabel: 'Enviando vídeo MP4 para a Meta Graph API...'
    });

    try {
      let response: Response;

      if (videoBlob) {
        const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
        let uploadedPublicUrl: string | null = null;

        if (videoBlob.size > 4 * 1024 * 1024) {
          try {
            const cfgRes = await fetch('/api/integrations/media/blob-upload');
            const cfgJson = (await cfgRes.json().catch(() => ({}))) as { enabled?: boolean };
            if (cfgRes.ok && cfgJson.enabled) {
              if (sessionRunRef.current === currentRun) {
                setPublishState({
                  kind: 'uploading',
                  stepLabel: 'Transferindo vídeo 9:16 para o storage de alta velocidade...'
                });
              }
              const uploaded = await upload(
                `instagram-uploads/reel-${Date.now()}.${ext}`,
                videoBlob,
                {
                  access: 'public',
                  handleUploadUrl: '/api/integrations/media/blob-upload',
                  contentType: videoBlob.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm')
                }
              );
              uploadedPublicUrl = uploaded.url;
            }
          } catch {
            uploadedPublicUrl = null;
          }
        }

        if (sessionRunRef.current === currentRun) {
          setPublishState({
            kind: 'uploading',
            stepLabel:
              'Criando container REELS, aguardando processamento da Meta e publicando...'
          });
        }

        if (uploadedPublicUrl) {
          response = await fetch('/api/instagram/publish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              videoUrl: uploadedPublicUrl,
              caption: caption.trim(),
              hashtags: hashtags.trim(),
              shareToFeed
            }),
            signal: AbortSignal.timeout(180_000)
          });
        } else {
          const form = new FormData();
          form.append('video', videoBlob, `viral-radar-reel.${ext}`);
          form.append('caption', caption.trim());
          form.append('hashtags', hashtags.trim());
          form.append('shareToFeed', shareToFeed ? 'true' : 'false');

          response = await fetch('/api/instagram/publish', {
            method: 'POST',
            body: form,
            signal: AbortSignal.timeout(180_000)
          });
        }
      } else {
        if (sessionRunRef.current === currentRun) {
          setPublishState({
            kind: 'uploading',
            stepLabel: 'Preparando MP4 e publicando Reel no Instagram...'
          });
        }

        response = await fetch('/api/instagram/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoUrl,
            cropConfig,
            caption: caption.trim(),
            hashtags: hashtags.trim(),
            shareToFeed
          }),
          signal: AbortSignal.timeout(180_000)
        });
      }

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        mediaId?: string;
        permalink?: string | null;
        username?: string | null;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Falha ao publicar o Reel no Instagram.');
      }

      onUpdateUpload?.(queueId, {
        status: 'published',
        externalUrl: data.permalink || null,
        errorMessage: null
      });

      if (sessionRunRef.current === currentRun) {
        setPublishState({
          kind: 'success',
          mediaId: data.mediaId || data.id || '',
          permalink: data.permalink || null,
          username: data.username || igAuth?.username || null
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro de conexão ao publicar no Instagram Reels.';
      onUpdateUpload?.(queueId, {
        status: 'error',
        errorMessage: msg
      });
      if (sessionRunRef.current === currentRun) {
        setPublishState({
          kind: 'error',
          message: msg
        });
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="instagram-publish-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.1] bg-[#121216] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white shadow-sm">
              <SiInstagram className="h-4 w-4" />
            </span>
            <div>
              <h3 id="instagram-publish-title" className="text-sm font-semibold text-zinc-100">
                Publicar no Instagram Reels
              </h3>
              <p className="font-mono text-[11px] text-zinc-400">
                Meta Graph API v21.0 · Unified Login
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-[auto_1fr]">
          {/* Preview 9:16 */}
          <div className="flex flex-col items-center gap-2">
            {posterUrl && cropConfig ? (
              <img
                src={posterUrl}
                alt="Preview 9:16 personalizado"
                className="aspect-[9/16] max-h-72 rounded-xl border border-white/[0.08] bg-black object-cover"
              />
            ) : previewSrc ? (
              <video
                key={previewSrc}
                src={previewSrc}
                controls
                loop
                muted
                playsInline
                className="aspect-[9/16] max-h-72 rounded-xl border border-white/[0.08] bg-black"
              />
            ) : (
              <div className="flex aspect-[9/16] h-72 items-center justify-center rounded-xl border border-white/[0.08] bg-black p-3 text-center text-xs text-zinc-500">
                Nenhum vídeo disponível
              </div>
            )}
            <span className="rounded border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 font-mono text-[10px] text-pink-300">
              {cropConfig
                ? `✂️ Corte 9:16 (${cropConfig.layoutMode === 'split' ? 'Webcam + Game' : 'Tela Cheia'})`
                : videoBlob
                  ? `9:16 MP4 · ${(videoBlob.size / (1024 * 1024)).toFixed(1)} MB`
                  : 'Clipe 9:16 auto'}
            </span>
          </div>

          {/* Right Column */}
          <div className="space-y-4">
            {/* Connected Account Bar */}
            {authLoading ? (
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-pink-400" />
                Verificando conta do Instagram...
              </div>
            ) : igAuth?.connected ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  {igAuth.avatarUrl ? (
                    <img
                      src={igAuth.avatarUrl}
                      alt={igAuth.handle || 'Instagram'}
                      className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/15"
                    />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pink-500/20 text-pink-300">
                      <SiInstagram className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-emerald-300">
                      Conectado como {igAuth.handle}
                    </p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {igAuth.displayName} · ID {igAuth.igUserId}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDisconnect}
                  disabled={disconnecting || isBusy}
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
              <div className="rounded-xl border border-pink-500/30 bg-pink-500/[0.08] p-3.5 text-xs text-zinc-200">
                <p className="font-semibold text-pink-200">
                  Conecte sua conta Instagram Profissional (Business / Creator)
                </p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Autenticação oficial via Facebook Login for Business (Unified Login).
                </p>
                {!igAuth?.configured && igAuth?.missingEnvVars?.length ? (
                  <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] text-amber-200">
                    Variáveis pendentes no servidor: {igAuth.missingEnvVars.join(', ')}
                  </p>
                ) : null}
                <a
                  href="/api/auth/instagram"
                  className="mt-3 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] px-3.5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Conectar Instagram
                </a>
              </div>
            )}

            {/* Caption */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="ig-reel-caption" className="text-xs font-medium text-zinc-300">
                  Legenda do Reel
                </label>
                <span
                  className={cn(
                    'font-mono text-[11px] tabular-nums',
                    overLimit ? 'text-rose-400' : 'text-zinc-500'
                  )}
                >
                  {fullCaptionLength}/{CAPTION_LIMIT}
                </span>
              </div>
              <textarea
                id="ig-reel-caption"
                rows={3}
                value={caption}
                maxLength={CAPTION_LIMIT}
                onChange={(e) => setCaption(e.target.value)}
                disabled={isBusy}
                placeholder="Escreva a legenda do seu Reel..."
                className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#0b0b0f] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-pink-500/60"
              />
            </div>

            {/* Hashtags */}
            <div className="space-y-1.5">
              <label htmlFor="ig-reel-hashtags" className="text-xs font-medium text-zinc-300">
                Hashtags
              </label>
              <input
                id="ig-reel-hashtags"
                type="text"
                value={hashtags}
                disabled={isBusy}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#reels #clips #viral"
                className="h-9 w-full rounded-xl border border-white/[0.08] bg-[#0b0b0f] px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-pink-500/60"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_TAGS.map((tag) => {
                  const active = tagList.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition cursor-pointer',
                        active
                          ? 'border-pink-500/50 bg-pink-500/15 text-pink-300'
                          : 'border-white/[0.08] bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Share to Feed */}
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={shareToFeed}
                disabled={isBusy}
                onChange={(e) => setShareToFeed(e.target.checked)}
                className="rounded border-white/20 bg-zinc-900 accent-pink-500"
              />
              Compartilhar também no Feed principal do perfil
            </label>

            {/* Duration Validation */}
            {(overDuration || underDuration) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  {overDuration
                    ? 'O Instagram Reels aceita vídeos de no máximo 90 segundos via API.'
                    : 'O Instagram Reels exige vídeos com pelo menos 3 segundos.'}
                </span>
              </div>
            )}

            {/* Loading Progress */}
            {publishState.kind === 'uploading' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-pink-500/30 bg-pink-500/10 p-3 text-xs text-pink-200">
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-pink-400" />
                <span>{publishState.stepLabel}</span>
              </div>
            )}

            {/* Success */}
            {publishState.kind === 'success' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-zinc-100">
                    Reel publicado com sucesso
                    {publishState.username ? ` em @${publishState.username.replace(/^@/, '')}` : ''}!
                  </p>
                  <p className="font-mono text-[11px] text-zinc-300">
                    ID da publicação: {publishState.mediaId}
                  </p>
                  {publishState.permalink && (
                    <a
                      href={publishState.permalink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-400 underline-offset-2 hover:underline"
                    >
                      Abrir Reel no Instagram
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Error */}
            {publishState.kind === 'error' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{publishState.message}</span>
              </div>
            )}

            {/* Submit / Next Action Buttons */}
            <div className="space-y-2">
              {publishState.kind === 'success' ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 cursor-pointer"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Publicar próximo clipe
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handlePublishReel()}
                  disabled={
                    !igAuth?.connected ||
                    !hasVideo ||
                    overLimit ||
                    overDuration ||
                    underDuration ||
                    isBusy
                  }
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-xs font-bold text-white shadow-[0_6px_20px_rgba(221,42,123,0.3)] transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Publicando Reel...
                    </>
                  ) : publishState.kind === 'error' ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Tentar novamente no Instagram Reels
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Publicar no Instagram Reels
                    </>
                  )}
                </button>
              )}

              {isBusy && (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-pink-500/35 bg-pink-500/10 text-xs font-semibold text-pink-200 transition hover:bg-pink-500/20 cursor-pointer"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Enviar em 2º plano e continuar clipando
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
