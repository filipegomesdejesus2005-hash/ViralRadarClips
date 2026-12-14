'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  X,
  Zap
} from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { PublishJobRecord, SocialProvider } from '@/lib/integrations/types';

export interface BackgroundUploadItem {
  id: string;
  jobId?: string;
  provider: SocialProvider;
  title: string;
  status: 'staging' | 'publishing' | 'published' | 'error';
  externalUrl?: string | null;
  errorMessage?: string | null;
  createdAt: number;
}

interface PublishQueueDockProps {
  items: BackgroundUploadItem[];
  onUpdateItem: (id: string, patch: Partial<BackgroundUploadItem>) => void;
  onDismissItem: (id: string) => void;
  onClearFinished: () => void;
}

const PROVIDER_ICON: Record<SocialProvider, React.ReactNode> = {
  tiktok: <SiTiktok className="h-3.5 w-3.5 text-cyan-300" />,
  youtube: <SiYoutube className="h-3.5 w-3.5 text-red-400" />,
  instagram: <SiInstagram className="h-3.5 w-3.5 text-pink-400" />
};

const PROVIDER_NAME: Record<SocialProvider, string> = {
  tiktok: 'TikTok',
  youtube: 'YouTube Shorts',
  instagram: 'Instagram Reels'
};

export function PublishQueueDock({
  items,
  onUpdateItem,
  onDismissItem,
  onClearFinished
}: PublishQueueDockProps) {
  const [collapsed, setCollapsed] = useState(false);

  // Faz polling em segundo plano dos jobs assíncronos mesmo com os modais fechados
  useEffect(() => {
    const activeJobItems = items.filter(
      (item) =>
        Boolean(item.jobId) &&
        (item.status === 'publishing' || item.status === 'staging')
    );
    if (activeJobItems.length === 0) return;

    const timer = setInterval(async () => {
      await Promise.all(
        activeJobItems.map(async (item) => {
          if (!item.jobId) return;
          try {
            const res = await fetch(`/api/integrations/publish/${item.jobId}`, {
              cache: 'no-store'
            });
            if (!res.ok) return;
            const data = (await res.json()) as { job?: PublishJobRecord };
            const job = data.job;
            if (!job) return;
            const target =
              job.targets.find((t) => t.provider === item.provider) || job.targets[0];
            if (!target) return;

            if (target.status === 'published') {
              onUpdateItem(item.id, {
                status: 'published',
                externalUrl: target.externalUrl,
                errorMessage: null
              });
            } else if (target.status === 'error') {
              onUpdateItem(item.id, {
                status: 'error',
                errorMessage: target.errorMessage || 'Falha ao publicar clipe.'
              });
            } else {
              onUpdateItem(item.id, {
                status: 'publishing'
              });
            }
          } catch {
            // tenta novamente no próximo ciclo
          }
        })
      );
    }, 2200);

    return () => clearInterval(timer);
  }, [items, onUpdateItem]);

  if (items.length === 0) return null;

  const activeCount = items.filter(
    (i) => i.status === 'staging' || i.status === 'publishing'
  ).length;
  const finishedCount = items.length - activeCount;

  return (
    <aside
      aria-label="Fila de uploads em segundo plano"
      className="fixed right-4 bottom-4 z-[65] w-[330px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/12 bg-[#121217]/95 text-zinc-100 shadow-[0_20px_50px_rgba(0,0,0,0.75)] backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#9146ff]/20 text-[#c4b5fd]">
            {activeCount > 0 ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-zinc-100">
              Fila Turbo de Uploads ({items.length})
            </p>
            <p className="text-[10px] text-zinc-400">
              {activeCount > 0
                ? `${activeCount} enviando em 2º plano · continue clipando`
                : 'Todos os envios finalizados'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1">
          {finishedCount > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              className="rounded-md px-2 py-1 text-[10px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-200 cursor-pointer"
            >
              Limpar
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expandir fila' : 'Minimizar fila'}
            className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 cursor-pointer"
          >
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-64 divide-y divide-white/[0.06] overflow-y-auto">
          {items.map((item) => (
            <div key={item.id} className="px-3.5 py-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0">{PROVIDER_ICON[item.provider]}</span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-100">
                      {item.title || 'Clipe Viral'}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {PROVIDER_NAME[item.provider]} ·{' '}
                      <span
                        className={cn(
                          item.status === 'published' && 'text-emerald-300',
                          item.status === 'error' && 'text-red-300',
                          (item.status === 'staging' || item.status === 'publishing') &&
                            'text-purple-300'
                        )}
                      >
                        {item.status === 'staging'
                          ? 'Preparando MP4 9:16...'
                          : item.status === 'publishing'
                            ? 'Publicando...'
                            : item.status === 'published'
                              ? 'Publicado!'
                              : 'Falhou'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {item.status === 'published' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : item.status === 'error' ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-400" />
                  )}
                  <button
                    type="button"
                    onClick={() => onDismissItem(item.id)}
                    aria-label="Remover da fila"
                    className="rounded p-0.5 text-zinc-500 transition hover:bg-white/[0.08] hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {item.externalUrl && (
                <a
                  href={item.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline"
                >
                  Abrir no {PROVIDER_NAME[item.provider]}
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}

              {item.errorMessage && (
                <p className="mt-1.5 line-clamp-3 text-[11px] leading-snug text-red-300">
                  {item.errorMessage}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
