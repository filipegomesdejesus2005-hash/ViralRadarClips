'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink
} from 'lucide-react';
import { SiInstagram, SiTiktok, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { ProviderConfigStatus, SocialProvider } from '@/lib/integrations/types';

interface IntegrationsPanelProps {
  providers: ProviderConfigStatus[];
  loading: boolean;
  banner: { kind: 'success' | 'error'; message: string } | null;
  onDismissBanner: () => void;
  onRefresh: () => void;
  onDisconnected: (provider: SocialProvider) => void;
}

const PROVIDER_META: Record<
  SocialProvider,
  {
    icon: React.ReactNode;
    accentBorder: string;
    accentBg: string;
    accentText: string;
    buttonClass: string;
    description: string;
    requirements: string;
  }
> = {
  tiktok: {
    icon: <SiTiktok className="h-5 w-5" />,
    accentBorder: 'hover:border-emerald-400/40',
    accentBg: 'bg-emerald-500/15 text-emerald-300',
    accentText: 'text-emerald-300',
    buttonClass:
      'bg-gradient-to-r from-[#ff0050] to-[#00f2ea] text-zinc-950 font-semibold hover:opacity-90',
    description:
      'Publique clipes 9:16 direto no seu perfil (Content Posting API v2) e acompanhe métricas reais em tempo real no Analytics TikTok (Display API v2).',
    requirements:
      'Escopos ativos: user.info.basic, video.publish, user.info.stats, video.list • Vídeos de 3s a 10min.'
  },
  youtube: {
    icon: <SiYoutube className="h-5 w-5" />,
    accentBorder: 'hover:border-red-500/40',
    accentBg: 'bg-red-500/15 text-red-400',
    accentText: 'text-red-400',
    buttonClass: 'bg-red-600 text-white font-semibold hover:bg-red-500',
    description: 'Envie cortes verticais automaticamente como YouTube Shorts via Data API v3.',
    requirements: 'Escopos: youtube.upload, youtube.readonly • Vertical 9:16 até 3min com #Shorts.'
  },
  instagram: {
    icon: <SiInstagram className="h-5 w-5" />,
    accentBorder: 'hover:border-pink-500/40',
    accentBg: 'bg-pink-500/15 text-pink-400',
    accentText: 'text-pink-400',
    buttonClass:
      'bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white font-semibold hover:opacity-90',
    description:
      'Publique Reels diretamente na sua conta Profissional via Meta Graph API v21.0 (Unified Login).',
    requirements:
      'Facebook Login for Business (config_id) • Conta Instagram Business/Creator • Vídeos MP4 até 90s.'
  }
};

export function IntegrationsPanel({
  providers,
  loading,
  banner,
  onDismissBanner,
  onRefresh,
  onDisconnected
}: IntegrationsPanelProps) {
  const [disconnecting, setDisconnecting] = useState<SocialProvider | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleDisconnect(provider: SocialProvider) {
    setDisconnecting(provider);
    setLocalError(null);
    try {
      const res =
        provider === 'instagram'
          ? await fetch('/api/auth/instagram/disconnect', { method: 'POST' })
          : await fetch(`/api/integrations/${provider}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível desconectar a conta.');
      }
      onDisconnected(provider);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao desconectar conta.');
    } finally {
      setDisconnecting(null);
    }
  }

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#9146ff]/15 text-[#b78bff]">
              <Link2 className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-semibold text-zinc-100">
              Integrações & Contas de Publicação
            </h2>
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Conecte suas contas de TikTok, YouTube Shorts e Instagram Reels via OAuth 2.0 para
            publicar clipes direto do Radar ou do Editor Vertical 9:16.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-white/[0.08] bg-[#0B1110]/90 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-emerald-400/30 hover:bg-white/[0.04] disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          Atualizar status
        </button>
      </div>

      {/* Security note */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-xs text-emerald-200/90">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <p>
          <strong className="font-semibold text-emerald-300">Tokens protegidos no servidor:</strong>{' '}
          seus tokens OAuth são armazenados criptografados exclusivamente no backend com renovação
          automática e proteção CSRF via cookie <code className="font-mono">HttpOnly</code>.
        </p>
      </div>

      {/* Callback / Action Banner */}
      {(banner || localError) && (
        <div
          className={cn(
            'flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
            banner?.kind === 'success' && !localError
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/30 bg-red-500/10 text-red-200'
          )}
        >
          <div className="flex items-start gap-2.5">
            {banner?.kind === 'success' && !localError ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{localError || banner?.message}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onDismissBanner();
            }}
            className="text-xs opacity-70 hover:opacity-100"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Provider Cards Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {providers.map((item) => {
          const meta = PROVIDER_META[item.provider];
          const isComingSoon = item.provider === 'instagram' || item.provider === 'youtube';
          const account = isComingSoon ? null : item.account;
          const isDisconnecting = disconnecting === item.provider;

          return (
            <div
              key={item.provider}
              className={cn(
                'bento-card flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0B1110]/85 p-5 transition duration-200',
                isComingSoon ? 'opacity-75' : meta.accentBorder
              )}
            >
              <div>
                {/* Card Top */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        isComingSoon ? 'bg-zinc-800/80 text-zinc-400' : meta.accentBg
                      )}
                    >
                      {meta.icon}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-zinc-100">{item.label}</h3>
                        {isComingSoon && (
                          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Em breve
                          </span>
                        )}
                      </div>
                      <span
                        className={cn(
                          'mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium',
                          isComingSoon
                            ? 'text-zinc-500'
                            : account
                              ? 'text-emerald-400'
                              : item.configured
                                ? 'text-zinc-400'
                                : 'text-amber-400'
                        )}
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            isComingSoon
                              ? 'bg-zinc-600'
                              : account
                                ? 'bg-emerald-400'
                                : item.configured
                                  ? 'bg-zinc-500'
                                  : 'bg-amber-400'
                          )}
                        />
                        {isComingSoon
                          ? 'Disponível em breve'
                          : account
                            ? 'Conectado'
                            : item.configured
                              ? 'Desconectado'
                              : 'Credenciais pendentes'}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-zinc-400">{meta.description}</p>
                <p className="mt-2 text-[11px] text-zinc-500">{meta.requirements}</p>

                {/* Connected Account Box */}
                {account && (
                  <div className="mt-4 space-y-2.5">
                    <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
                      {account.avatarUrl ? (
                        <img
                          src={account.avatarUrl}
                          alt={account.displayName}
                          className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-white/10"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-zinc-200">
                          {account.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-100">
                          {account.displayName}
                        </p>
                        <p className="truncate font-mono text-[11px] text-zinc-400">
                          {account.handle}
                        </p>
                      </div>
                    </div>

                    {item.provider === 'tiktok' && (
                      (() => {
                        const scopes = account.scopes || [];
                        const hasAnalyticsScopes =
                          scopes.includes('video.list') && scopes.includes('user.info.stats');
                        return hasAnalyticsScopes ? (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.07] px-3 py-2 text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              Analytics Display v2 ativo
                            </span>
                            <Link
                              href="/analytics"
                              className="inline-flex items-center gap-1 font-semibold text-white hover:text-emerald-200"
                            >
                              <BarChart3 className="h-3 w-3 text-emerald-300" />
                              Abrir Analytics →
                            </Link>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-3 py-2 text-[11px]">
                            <span className="text-amber-200">
                              Token antigo sem leitura de vídeos — reconecte 1x para liberar o Analytics:
                            </span>
                            <a
                              href="/api/integrations/tiktok/connect?scopes=analytics&returnTo=/analytics"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-semibold text-zinc-950 hover:bg-emerald-400"
                            >
                              <BarChart3 className="h-3 w-3" />
                              Ativar Analytics
                            </a>
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}

                {/* Missing env vars hint */}
                {!isComingSoon && !item.configured && (
                  <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-3 text-[11px] text-amber-200/90">
                    <p className="font-medium text-amber-300">Configure no arquivo .env:</p>
                    <p className="mt-1 font-mono text-[10px] text-amber-200/80">
                      {item.missingEnvVars.join(', ')}
                    </p>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="mt-5 flex items-center gap-2 pt-3 border-t border-white/[0.06]">
                {isComingSoon ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-semibold text-zinc-500 cursor-not-allowed select-none"
                  >
                    {meta.icon}
                    <span>{item.label} — Em breve</span>
                  </button>
                ) : account ? (
                  <>
                    <a
                      href={
                        item.provider === 'instagram'
                          ? '/api/auth/instagram'
                          : `/api/integrations/${item.provider}/connect?scopes=analytics&returnTo=/integracoes`
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.07]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Reconectar
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDisconnect(item.provider)}
                      disabled={isDisconnecting}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                    >
                      {isDisconnecting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Unlink className="h-3.5 w-3.5" />
                      )}
                      Desconectar
                    </button>
                  </>
                ) : (
                  <a
                    href={
                      item.configured
                        ? item.provider === 'instagram'
                          ? '/api/auth/instagram'
                          : `/api/integrations/${item.provider}/connect?scopes=analytics&returnTo=/integracoes`
                        : undefined
                    }
                    aria-disabled={!item.configured}
                    onClick={(e) => {
                      if (!item.configured) e.preventDefault();
                    }}
                    className={cn(
                      'inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs transition',
                      item.configured
                        ? meta.buttonClass
                        : 'cursor-not-allowed border border-white/[0.08] bg-white/[0.03] text-zinc-500'
                    )}
                  >
                    {meta.icon}
                    {item.provider === 'instagram'
                      ? 'Conectar Instagram'
                      : `Conectar ${item.label}`}
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
