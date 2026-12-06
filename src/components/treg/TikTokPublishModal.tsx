'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Send, X } from 'lucide-react';
import { SiTiktok } from 'react-icons/si';
import { cn } from '@/lib/utils';

type Privacy = 'PUBLIC' | 'FRIENDS' | 'PRIVATE';

export interface TikTokPublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoBlob: Blob | null;
  videoUrl?: string;
  /** Optional URL used only for the preview player (e.g. the local stream proxy). */
  previewUrl?: string;
  defaultTitle?: string;
}

const CAPTION_LIMIT = 2200;
const QUICK_TAGS = ['#twitch', '#clips', '#gaming', '#fyp', '#viral'];
const PRIVACY_OPTIONS: Array<{ value: Privacy; label: string }> = [
  { value: 'PUBLIC', label: 'Público' },
  { value: 'FRIENDS', label: 'Amigos' },
  { value: 'PRIVATE', label: 'Privado' }
];

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; postUrl: string | null; callId: string | null }
  | { kind: 'setup'; message: string }
  | { kind: 'error'; message: string };

function newIdempotencyKey(): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `vr_tiktok_${rand}`;
}

export function TikTokPublishModal({
  isOpen,
  onClose,
  videoBlob,
  videoUrl,
  previewUrl,
  defaultTitle = ''
}: TikTokPublishModalProps) {
  const [caption, setCaption] = useState(defaultTitle);
  const [hashtags, setHashtags] = useState('#twitch #clips #viral');
  const [privacy, setPrivacy] = useState<Privacy>('PUBLIC');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const idempotencyKeyRef = useRef<string>(newIdempotencyKey());

  // Reset form whenever the modal opens for a new video
  useEffect(() => {
    if (!isOpen) return;
    setCaption(defaultTitle);
    setHashtags('#twitch #clips #viral');
    setPrivacy('PUBLIC');
    setStatus({ kind: 'idle' });
    idempotencyKeyRef.current = newIdempotencyKey();
  }, [isOpen, defaultTitle, videoBlob, videoUrl]);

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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && status.kind !== 'loading') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, status.kind]);

  if (!isOpen) return null;

  const previewSrc = blobUrl || previewUrl || videoUrl || '';
  const tagList = hashtags.split(/\s+/).filter(Boolean);
  const totalLength = (caption.trim() + (tagList.length ? `\n\n${tagList.join(' ')}` : '')).length;
  const overLimit = totalLength > CAPTION_LIMIT;
  const hasVideo = Boolean(videoBlob || videoUrl);
  const isLoading = status.kind === 'loading';

  function toggleTag(tag: string) {
    setHashtags((prev) => {
      const list = prev.split(/\s+/).filter(Boolean);
      const next = list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag];
      return next.join(' ');
    });
  }

  async function handlePublish() {
    if (!hasVideo || overLimit || isLoading) return;
    setStatus({ kind: 'loading' });

    const form = new FormData();
    if (videoBlob) {
      const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
      let directBlobUrl: string | null = null;
      try {
        const cfgRes = await fetch('/api/integrations/media/blob-upload');
        const cfgJson = (await cfgRes.json().catch(() => ({}))) as { enabled?: boolean };
        if (cfgRes.ok && cfgJson.enabled) {
          const uploaded = await upload(
            `treg-uploads/viral-radar-${Date.now()}.${ext}`,
            videoBlob,
            {
              access: 'public',
              handleUploadUrl: '/api/integrations/media/blob-upload',
              contentType: videoBlob.type || (ext === 'mp4' ? 'video/mp4' : 'video/webm')
            }
          );
          directBlobUrl = uploaded.url;
        }
      } catch {
        directBlobUrl = null;
      }

      if (directBlobUrl) {
        form.append('videoUrl', directBlobUrl);
      } else {
        form.append('video', videoBlob, `viral-radar-9x16.${ext}`);
      }
    } else if (videoUrl) {
      form.append('videoUrl', videoUrl);
    }
    form.append('caption', caption.trim());
    form.append('hashtags', hashtags.trim());
    form.append('privacy', privacy);
    form.append('idempotencyKey', idempotencyKeyRef.current);

    try {
      const res = await fetch('/api/treg/publish', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
        body: form
      });
      const data = await res.json().catch(() => ({}));

      if (data.ok) {
        setStatus({ kind: 'success', postUrl: data.postUrl || null, callId: data.callId || null });
        return;
      }
      if (data.needsSetup) {
        setStatus({ kind: 'setup', message: data.message || 'Integração pendente de configuração.' });
        return;
      }
      setStatus({
        kind: 'error',
        message: data.message || data.error || 'Falha ao publicar no TikTok. Tente novamente.'
      });
    } catch {
      setStatus({ kind: 'error', message: 'Erro de conexão ao enviar para o TikTok.' });
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tiktok-publish-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900">
              <SiTiktok className="h-3.5 w-3.5 text-zinc-100" />
            </span>
            <div>
              <h3 id="tiktok-publish-title" className="text-sm font-medium text-zinc-100">
                Publicar no TikTok
              </h3>
              <p className="font-mono text-[11px] text-zinc-500">via treg.to · Postiz</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Fechar"
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-100 transition disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-[auto_1fr]">
          {/* Preview 9:16 */}
          <div className="flex flex-col items-center gap-2">
            {previewSrc ? (
              <video
                key={previewSrc}
                src={previewSrc}
                controls
                loop
                muted
                playsInline
                className="aspect-[9/16] max-h-72 rounded-lg border border-zinc-800 bg-black"
              />
            ) : (
              <div className="flex aspect-[9/16] h-72 items-center justify-center rounded-lg border border-zinc-800 bg-black p-3 text-center text-xs text-zinc-500">
                Nenhum vídeo disponível
              </div>
            )}
            <span className="rounded border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
              {videoBlob ? `9:16 · ${(videoBlob.size / (1024 * 1024)).toFixed(1)} MB` : 'Clipe original'}
            </span>
          </div>

          {/* Form */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tiktok-caption" className="text-xs font-medium text-zinc-300">
                  Legenda
                </label>
                <span
                  className={cn(
                    'font-mono text-[11px] tabular-nums',
                    overLimit ? 'text-rose-400' : 'text-zinc-500'
                  )}
                >
                  {totalLength}/{CAPTION_LIMIT}
                </span>
              </div>
              <textarea
                id="tiktok-caption"
                rows={4}
                value={caption}
                maxLength={CAPTION_LIMIT}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Escreva a legenda do vídeo..."
                className="w-full resize-none rounded-md border border-zinc-800 bg-zinc-900/60 p-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-zinc-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tiktok-hashtags" className="text-xs font-medium text-zinc-300">
                Hashtags
              </label>
              <input
                id="tiktok-hashtags"
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#twitch #clips #viral"
                className="h-9 w-full rounded-md border border-zinc-800 bg-zinc-900/60 px-2.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-zinc-600"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {QUICK_TAGS.map((tag) => {
                  const active = tagList.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition cursor-pointer',
                        active
                          ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-400'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-300">Privacidade</span>
              <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-900/60 p-1">
                {PRIVACY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPrivacy(opt.value)}
                    className={cn(
                      'rounded py-1.5 text-xs transition cursor-pointer',
                      privacy === opt.value
                        ? 'bg-zinc-800 font-medium text-zinc-100'
                        : 'text-zinc-500 hover:text-zinc-300'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Status */}
            {status.kind === 'success' && (
              <div className="flex items-start gap-2 rounded-md border border-emerald-400/30 bg-emerald-400/10 p-3 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="space-y-1">
                  <p className="font-medium text-zinc-100">Enviado para o TikTok!</p>
                  {status.postUrl ? (
                    <a
                      href={status.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-400 underline-offset-2 hover:underline"
                    >
                      Abrir post <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <p className="text-zinc-400">
                      O TikTok processa o vídeo em instantes; o post aparecerá no seu perfil.
                    </p>
                  )}
                  {status.callId && (
                    <p className="font-mono text-[10px] tabular-nums text-zinc-500">
                      call_id {status.callId}
                    </p>
                  )}
                </div>
              </div>
            )}

            {status.kind === 'setup' && (
              <div className="flex items-start gap-2 rounded-md border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{status.message}</span>
              </div>
            )}

            {status.kind === 'error' && (
              <div className="flex items-start gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{status.message}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handlePublish}
              disabled={!hasVideo || overLimit || isLoading || status.kind === 'success'}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-zinc-100 text-sm font-medium text-zinc-950 hover:bg-white transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Enviando para o TikTok...
                </>
              ) : status.kind === 'success' ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Publicado
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Publicar no TikTok
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
