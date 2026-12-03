'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Heart,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Users
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CompetitorComment {
  author: string;
  text: string;
  likes: number;
}

interface InsightsResult {
  ok: boolean;
  configured: boolean;
  platform?: 'youtube' | 'tiktok' | 'instagram' | 'x';
  kind?: 'video' | 'profile';
  title?: string;
  author?: string;
  avatar?: string;
  metrics?: {
    views?: number;
    likes?: number;
    comments?: number;
    followers?: number;
    shares?: number;
  };
  topComments?: CompetitorComment[];
  suggestedHooks?: string[];
  suggestedTitles?: string[];
  errorCode?: string;
  error?: string;
  quotaExceeded?: boolean;
}

function fmt(n?: number): string {
  if (n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR');
}

export function CompetitorInsightsPanel({
  onQuotaExceeded
}: {
  onQuotaExceeded?: () => void;
}) {
  const [target, setTarget] = useState('');
  const [platformHint, setPlatformHint] = useState<'auto' | 'youtube' | 'tiktok' | 'instagram' | 'x'>('auto');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<InsightsResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!target.trim()) return;

    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/treg/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: target.trim(),
          platform: platformHint === 'auto' ? undefined : platformHint
        })
      });
      const data: InsightsResult = await res.json();
      setResult(data);
      if (data.quotaExceeded || data.errorCode === 'QUOTA_EXCEEDED') {
        onQuotaExceeded?.();
      }
    } catch {
      setResult({
        ok: false,
        configured: true,
        error: 'Erro de comunicação ao analisar o concorrente.'
      });
    } finally {
      setLoading(false);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <section className="space-y-5">
      {/* Formulário de busca */}
      <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00e676]/30 bg-[#00e676]/10 text-[#53fc18]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Espião de Concorrentes e Gerador de Hooks
            </h2>
            <p className="text-xs text-zinc-400">
              Cole a URL de um vídeo viral ou @handle (YouTube, TikTok, Instagram ou X) para minerar métricas, comentários e ganchos de 3 segundos
            </p>
          </div>
        </div>

        <form onSubmit={handleAnalyze} className="flex flex-col gap-2.5 sm:flex-row">
          <select
            value={platformHint}
            onChange={(e) =>
              setPlatformHint(e.target.value as 'auto' | 'youtube' | 'tiktok' | 'instagram' | 'x')
            }
            aria-label="Plataforma do alvo"
            className="h-10 rounded-lg border border-white/[0.08] bg-[#09090b] px-3 text-xs font-medium text-zinc-200 outline-none focus:border-[#9146ff]"
          >
            <option value="auto">Auto (URL)</option>
            <option value="tiktok">TikTok (@)</option>
            <option value="youtube">YouTube (@)</option>
            <option value="instagram">Instagram (@)</option>
            <option value="x">X / Twitter (@)</option>
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Ex: https://www.youtube.com/watch?v=... ou @casimiro"
              className="h-10 w-full rounded-lg border border-white/[0.08] bg-[#09090b] pr-3 pl-9 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[#9146ff]"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !target.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#9146ff] to-[#6d28d9] px-5 text-xs font-bold text-white shadow-[0_4px_16px_rgba(145,70,255,0.35)] hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading ? 'Minerando...' : 'Analisar & Gerar Hooks'}
          </button>
        </form>
      </div>

      {/* Resultado de erro / não configurado */}
      {result && !result.ok && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-white">
                {result.errorCode === 'QUOTA_EXCEEDED'
                  ? 'Limite diário do plano atingido'
                  : !result.configured
                    ? 'Módulo aguardando TREG_TOKEN'
                    : 'Não foi possível concluir a análise'}
              </p>
              <p className="mt-0.5 text-zinc-300">{result.error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Resultado completo */}
      {result && result.ok && (
        <div className="space-y-5">
          {/* Métricas */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="rounded bg-[#9146ff]/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#bf94ff]">
                  {result.platform} · {result.kind === 'video' ? 'Vídeo' : 'Perfil'}
                </span>
                <h3 className="mt-1.5 text-base font-bold text-white">{result.title}</h3>
                <p className="text-xs text-zinc-400">Criador: {result.author}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-white/[0.06] bg-[#09090b] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Eye className="h-3.5 w-3.5 text-[#bf94ff]" /> Visualizações
                </div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {fmt(result.metrics?.views)}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#09090b] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Heart className="h-3.5 w-3.5 text-rose-400" /> Curtidas
                </div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {fmt(result.metrics?.likes)}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#09090b] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <MessageSquare className="h-3.5 w-3.5 text-[#53fc18]" /> Comentários
                </div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {fmt(result.metrics?.comments)}
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-[#09090b] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <Users className="h-3.5 w-3.5 text-cyan-400" /> Seguidores
                </div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {fmt(result.metrics?.followers)}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Hooks de 3s & Títulos */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-4 space-y-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#bf94ff]">
                  Hooks de 3 Segundos (Clique para copiar)
                </h4>
                <div className="mt-2.5 space-y-2">
                  {(result.suggestedHooks || []).map((hook, idx) => {
                    const key = `hook-${idx}`;
                    const copied = copiedKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => copyText(key, hook)}
                        className={cn(
                          'flex w-full items-start justify-between gap-2 rounded-lg border p-3 text-left text-xs transition cursor-pointer',
                          copied
                            ? 'border-[#00e676]/50 bg-[#00e676]/10 text-white'
                            : 'border-white/[0.06] bg-[#09090b] text-zinc-200 hover:border-[#9146ff]/45'
                        )}
                      >
                        <span className="leading-relaxed">{hook}</span>
                        {copied ? (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#53fc18]" />
                        ) : (
                          <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#53fc18]">
                  Sugestões de Títulos Virais
                </h4>
                <div className="mt-2.5 space-y-2">
                  {(result.suggestedTitles || []).map((titleOpt, idx) => {
                    const key = `title-${idx}`;
                    const copied = copiedKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => copyText(key, titleOpt)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#09090b] px-3 py-2 text-left text-xs text-zinc-200 hover:border-[#00e676]/45 transition cursor-pointer"
                      >
                        <span>{titleOpt}</span>
                        {copied ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#53fc18]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Top Comentários Engajados */}
            <div className="rounded-xl border border-white/[0.08] bg-[#121216] p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Top Comentários Engajados ({result.topComments?.length || 0})
              </h4>

              {!result.topComments || result.topComments.length === 0 ? (
                <p className="rounded-lg border border-white/[0.06] bg-[#09090b] p-4 text-xs text-zinc-500">
                  Nenhum comentário público retornado para este alvo (para perfis, informe a URL de um vídeo específico para minerar os comentários).
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {result.topComments.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-white/[0.06] bg-[#09090b] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-200">{c.author}</span>
                        <span className="font-mono text-rose-400">
                          ♥ {c.likes.toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-300">{c.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
