'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Loader2,
  Send,
  Share2,
  X
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface PublishChannel {
  id: string;
  name: string;
  identifier: string;
  picture: string;
  disabled: boolean;
}

interface DirectPublishModalProps {
  open: boolean;
  onClose: () => void;
  clipId: string;
  platform: 'twitch' | 'kick';
  defaultTitle?: string;
  defaultMediaUrl?: string;
}

export function DirectPublishModal({
  open,
  onClose,
  clipId,
  platform,
  defaultTitle = '',
  defaultMediaUrl = ''
}: DirectPublishModalProps) {
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [channels, setChannels] = useState<PublishChannel[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [title, setTitle] = useState(defaultTitle);
  const [caption, setCaption] = useState('');
  const [hashtagsInput, setHashtagsInput] = useState('#shorts #clips #viral #gaming');
  const [mediaUrl, setMediaUrl] = useState(defaultMediaUrl);
  const [publishType, setPublishType] = useState<'now' | 'schedule' | 'draft'>('now');
  const [scheduleDate, setScheduleDate] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle || `Clipe viral (${platform.toUpperCase()})`);
    setMediaUrl(defaultMediaUrl);
    setStatusMessage(null);

    let cancelled = false;
    async function loadChannels() {
      setLoadingChannels(true);
      try {
        const res = await fetch('/api/treg/publish');
        const data = await res.json();
        if (cancelled) return;
        setConfigured(Boolean(data.configured));
        const activeChannels: PublishChannel[] = (data.channels || []).filter(
          (ch: PublishChannel) => !ch.disabled
        );
        setChannels(activeChannels);
        if (!data.ok && data.error) {
          setStatusMessage({
            type: data.configured ? 'error' : 'info',
            text: data.error
          });
        }
      } catch {
        if (!cancelled) {
          setStatusMessage({
            type: 'error',
            text: 'Não foi possível consultar os canais conectados no momento.'
          });
        }
      } finally {
        if (!cancelled) setLoadingChannels(false);
      }
    }

    loadChannels();
    return () => {
      cancelled = true;
    };
  }, [open, defaultTitle, defaultMediaUrl, platform]);

  if (!open) return null;

  function toggleChannel(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);

    const selectedChannels = channels
      .filter((ch) => selectedIds.includes(ch.id))
      .map((ch) => ({ id: ch.id, identifier: ch.identifier }));

    const hashtags = hashtagsInput
      .split(/[\s,]+/)
      .map((h) => h.trim())
      .filter(Boolean);

    const idempotencyKey = `vr_${clipId}_${Date.now()}`;

    try {
      const res = await fetch('/api/treg/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          clipId,
          platform,
          title,
          caption,
          hashtags,
          mediaUrl: mediaUrl.trim() || undefined,
          publishType,
          scheduleDate: publishType === 'schedule' ? scheduleDate : undefined,
          channels: selectedChannels,
          idempotencyKey
        })
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Falha ao publicar o clipe.'
        });
        return;
      }

      setStatusMessage({
        type: 'success',
        text:
          publishType === 'schedule'
            ? '✅ Clipe agendado com sucesso nas redes selecionadas!'
            : publishType === 'draft'
              ? '✅ Rascunho salvo com sucesso no Postiz!'
              : '🚀 Clipe enviado para publicação direta com sucesso!'
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Erro de conexão ao enviar publicação. Tente novamente.'
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#121216] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9146ff]/20 text-[#bf94ff]">
              <Share2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-white">Publicar Direto nas Redes</h3>
              <p className="text-[11px] text-zinc-400">
                TikTok · Instagram Reels · YouTube Shorts · X (via treg.to / Postiz)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-zinc-900 p-1.5 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="space-y-4">
          {/* Seleção de redes conectadas */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-300">
              Redes Conectadas (Postiz)
            </label>

            {loadingChannels ? (
              <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#09090b] p-3 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9146ff]" />
                Carregando canais conectados...
              </div>
            ) : channels.length === 0 ? (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200 leading-relaxed">
                {!configured
                  ? 'Integração treg.to ainda não configurada (TREG_TOKEN). O botão "Renderizar e Baixar 9:16" continua disponível normalmente.'
                  : 'Nenhum canal Postiz ativo encontrado nesta conta. Conecte TikTok, Reels, Shorts ou X no seu workspace Postiz.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {channels.map((ch) => {
                  const selected = selectedIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChannel(ch.id)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer',
                        selected
                          ? 'border-[#00e676]/50 bg-[#00e676]/10 text-white'
                          : 'border-white/[0.08] bg-[#09090b] text-zinc-300 hover:border-white/20'
                      )}
                    >
                      <span className="truncate font-semibold">{ch.name}</span>
                      <span className="ml-auto rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
                        {ch.identifier}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Título */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título chamativo para Shorts / Reels / TikTok..."
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090b] px-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#9146ff]"
            />
          </div>

          {/* Legenda */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300">Legenda / Copy</label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Escreva a legenda ou cole um hook gerado no Radar..."
              className="w-full rounded-lg border border-white/[0.08] bg-[#09090b] p-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#9146ff]"
            />
          </div>

          {/* Hashtags */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300">Hashtags</label>
            <input
              type="text"
              value={hashtagsInput}
              onChange={(e) => setHashtagsInput(e.target.value)}
              placeholder="#shorts #clips #viral"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090b] px-3 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-[#9146ff]"
            />
          </div>

          {/* URL pública opcional da mídia */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-300">
              URL Pública do Vídeo MP4 (opcional para anexo Postiz)
            </label>
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://..."
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090b] px-3 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-[#9146ff]"
            />
          </div>

          {/* Modo de publicação */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'now', label: 'Publicar Agora' },
                { id: 'schedule', label: 'Agendar' },
                { id: 'draft', label: 'Rascunho' }
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPublishType(opt.id)}
                className={cn(
                  'rounded-lg border py-2 text-xs font-semibold transition cursor-pointer',
                  publishType === opt.id
                    ? 'border-[#9146ff]/50 bg-[#9146ff]/20 text-white'
                    : 'border-white/[0.08] bg-[#09090b] text-zinc-400 hover:text-zinc-200'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {publishType === 'schedule' && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Calendar className="h-3.5 w-3.5 text-[#bf94ff]" />
                Data e hora do agendamento
              </label>
              <input
                type="datetime-local"
                required
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#09090b] px-3 text-xs text-white outline-none focus:border-[#9146ff]"
              />
            </div>
          )}

          {statusMessage && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-lg border p-3 text-xs leading-relaxed',
                statusMessage.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : statusMessage.type === 'error'
                    ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              )}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/[0.08] bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !configured}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#9146ff] to-[#6d28d9] px-4 py-2 text-xs font-bold text-white shadow-[0_6px_20px_rgba(145,70,255,0.35)] hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {submitting ? 'Enviando...' : 'Confirmar Publicação'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
