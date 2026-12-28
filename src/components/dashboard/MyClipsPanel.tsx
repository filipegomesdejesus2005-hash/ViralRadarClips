'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Smartphone,
  Tv,
  X
} from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/format';
import {
  BrandGradientText,
  PLATFORM_ACCENT,
  PlatformHoverFrame,
  StreamerAvatar
} from './PlatformVisuals';
import type { ClipItem, Platform, PlatformFilter } from '@/types/radar';

interface MyClipsIdentity {
  connected: boolean;
  id?: string;
  user_id?: string | null;
  login?: string;
  username?: string;
  display_name: string;
  avatar: string;
}

interface MyClipsApiResponse {
  clips: ClipItem[];
  identities?: {
    twitch: MyClipsIdentity | null;
    kick: MyClipsIdentity | null;
  };
  scannedChannels?: {
    twitch: number;
    kick: number;
  };
  error?: string;
}

interface MyClipsPanelProps {
  downloadingIds: Record<string, boolean>;
  onWatch: (clipId: string, platform: Platform, videoUrl?: string) => void;
  onDownload: (clip: ClipItem) => void;
  onOpenEditor: (clip: ClipItem) => void;
  onSendToTikTok?: (clip: ClipItem) => void;
  onSendToInstagram?: (clip: ClipItem) => void;
  onSendToYouTube?: (clip: ClipItem) => void;
}

function formatClipBadgeClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/** Formata a duração explicitamente em minutos e segundos: ex. "1 min 00 s" ou "0 min 45 s" */
export function formatDurationInMinutesLabel(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins} min ${String(secs).padStart(2, '0')} s`;
}

/** Formata o minuto da live (vod_offset em segundos): ex. "84 min de live (1h 24m)" */
function formatVodOffsetMinutesLabel(offsetSeconds: number): string {
  const totalSec = Math.max(0, Math.round(offsetSeconds));
  const totalMins = Math.floor(totalSec / 60);
  if (totalMins < 60) {
    const remSec = totalSec % 60;
    return `aos ${totalMins} min ${String(remSec).padStart(2, '0')}s da live`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `aos ${totalMins} min da live (${hours}h ${String(mins).padStart(2, '0')}m)`;
}

/** Formata o dia e horário completo em pt-BR: ex. "24/12/2026 às 21:42" */
function formatClipCreatedDay(iso?: string | null): string {
  if (!iso) return 'Data indisponível';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Data indisponível';
  const dayStr = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  const timeStr = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit'
  });
  return `${dayStr} às ${timeStr}`;
}

const SECONDARY_BTN =
  'inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md bg-[#2f2f35] text-[12px] font-semibold text-[#efeff1] transition hover:bg-[#3a3a3d] disabled:opacity-50 cursor-pointer';

export function MyClipsPanel({
  downloadingIds,
  onWatch,
  onDownload,
  onOpenEditor,
  onSendToTikTok,
  onSendToInstagram,
  onSendToYouTube
}: MyClipsPanelProps) {
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [identities, setIdentities] = useState<{
    twitch: MyClipsIdentity | null;
    kick: MyClipsIdentity | null;
  }>({ twitch: null, kick: null });
  const [scannedChannels, setScannedChannels] = useState<{ twitch: number; kick: number }>({
    twitch: 0,
    kick: 0
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [daysFilter, setDaysFilter] = useState<'all' | '7' | '30' | '90'>('all');
  const [sortOrder, setSortOrder] = useState<'date' | 'views' | 'velocity'>('date');
  const [channelInput, setChannelInput] = useState('');
  const [activeChannelQuery, setActiveChannelQuery] = useState('');
  const [manualTwitchNick, setManualTwitchNick] = useState('');
  const [manualKickNick, setManualKickNick] = useState('');

  const loadMyClips = useCallback(
    async (opts?: {
      channelOverride?: string;
      twitchUserOverride?: string;
      kickUserOverride?: string;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          days: daysFilter,
          sort: sortOrder,
          platform: 'all'
        });
        const ch =
          opts?.channelOverride !== undefined ? opts.channelOverride : activeChannelQuery;
        if (ch.trim()) {
          params.set('channel', ch.trim());
        }
        const twNick =
          opts?.twitchUserOverride !== undefined ? opts.twitchUserOverride : manualTwitchNick;
        if (twNick.trim()) {
          params.set('twitch_user', twNick.trim());
        }
        const kkNick =
          opts?.kickUserOverride !== undefined ? opts.kickUserOverride : manualKickNick;
        if (kkNick.trim()) {
          params.set('kick_user', kkNick.trim());
        }

        const res = await fetch(`/api/my-clips?${params.toString()}`, {
          cache: 'no-store'
        });
        const data = (await res.json().catch(() => ({}))) as MyClipsApiResponse;
        if (!res.ok) {
          throw new Error(data.error || 'Não foi possível carregar seus clipes.');
        }

        setClips(Array.isArray(data.clips) ? data.clips : []);
        setIdentities({
          twitch: data.identities?.twitch || null,
          kick: data.identities?.kick || null
        });
        setScannedChannels({
          twitch: data.scannedChannels?.twitch || 0,
          kick: data.scannedChannels?.kick || 0
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao buscar seus clipes.');
      } finally {
        setLoading(false);
      }
    },
    [daysFilter, sortOrder, activeChannelQuery, manualTwitchNick, manualKickNick]
  );

  useEffect(() => {
    void loadMyClips();
  }, [daysFilter, sortOrder, activeChannelQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const visibleClips = useMemo(() => {
    if (platformFilter === 'all') return clips;
    return clips.filter((c) => c.platform === platformFilter);
  }, [clips, platformFilter]);

  const stats = useMemo(() => {
    const twitchCount = visibleClips.filter((c) => c.platform === 'twitch').length;
    const kickCount = visibleClips.filter((c) => c.platform === 'kick').length;
    const channelsSet = new Set(
      visibleClips.map(
        (c) => `${c.platform}:${(c.broadcaster_slug || c.broadcaster_name || '').toLowerCase()}`
      )
    );
    const totalSeconds = visibleClips.reduce((acc, c) => acc + (Number(c.duration) || 0), 0);
    return {
      twitchCount,
      kickCount,
      uniqueChannels: channelsSet.size,
      totalMinutesLabel: formatDurationInMinutesLabel(totalSeconds)
    };
  }, [visibleClips]);

  const hasAnyIdentity = Boolean(identities.twitch || identities.kick);

  function handleChannelSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setActiveChannelQuery(channelInput.trim());
  }

  function handleManualIdentitySubmit(e: React.FormEvent) {
    e.preventDefault();
    void loadMyClips({
      twitchUserOverride: manualTwitchNick,
      kickUserOverride: manualKickNick
    });
  }

  return (
    <section className="space-y-6">
      {/* Cabeçalho Meus Clipes */}
      <div className="rounded-lg border border-white/10 bg-[#18181b] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-[#9146ff] to-[#53fc18] text-black">
                <Scissors className="h-4 w-4" />
              </span>
              <h1 className="text-xl font-bold tracking-tight text-[#efeff1]">
                Meus <BrandGradientText>Clipes Criados</BrandGradientText>
              </h1>
            </div>
            <p className="text-[13px] text-[#adadb8]">
              Somente os clipes feitos por você na Twitch e na Kick — com canal clipado, data completa e duração em minutos.
            </p>
          </div>

          {/* Identidades conectadas + botão Atualizar */}
          <div className="flex flex-wrap items-center gap-2">
            {identities.twitch ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#9146ff]/40 bg-[#9146ff]/15 px-2.5 py-1 text-xs font-semibold text-[#d8b4fe]">
                <SiTwitch className="h-3.5 w-3.5 text-[#9146ff]" />
                {identities.twitch.display_name}
              </span>
            ) : (
              <a
                href="/auth/twitch"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#9146ff] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#772ce8]"
              >
                <SiTwitch className="h-3.5 w-3.5" />
                Conectar Twitch
              </a>
            )}

            {identities.kick ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#53fc18]/35 bg-[#53fc18]/12 px-2.5 py-1 text-xs font-semibold text-[#53fc18]">
                <SiKick className="h-3.5 w-3.5" />
                {identities.kick.display_name}
              </span>
            ) : (
              <a
                href="/auth/kick"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#53fc18] px-2.5 py-1 text-xs font-bold text-black transition hover:bg-[#45e010]"
              >
                <SiKick className="h-3.5 w-3.5" />
                Conectar Kick
              </a>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadMyClips()}
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#2f2f35] px-2.5 text-xs font-semibold text-[#efeff1] transition hover:bg-[#3a3a3d] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Resumo rápido: Quantidade, Canais Clipados e Minutos Totais */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-white/[0.07] bg-[#0e0e10] px-3.5 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#adadb8]">
              Clipes feitos por você
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-white">
                {visibleClips.length}
              </span>
              <span className="font-mono text-[11px] text-[#adadb8]">
                <span className="text-[#bf94ff]">Twitch: {stats.twitchCount}</span>
                {' · '}
                <span className="text-[#53fc18]">Kick: {stats.kickCount}</span>
              </span>
            </div>
          </div>

          <div className="rounded-md border border-white/[0.07] bg-[#0e0e10] px-3.5 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#adadb8]">
              Canais que você clipou
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-white">
                {stats.uniqueChannels}
              </span>
              <span className="text-[11px] text-[#adadb8]">
                {scannedChannels.twitch + scannedChannels.kick} canais verificados
              </span>
            </div>
          </div>

          <div className="rounded-md border border-white/[0.07] bg-[#0e0e10] px-3.5 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#adadb8]">
              Tempo total clipado
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-[#53fc18]">
                {stats.totalMinutesLabel}
              </span>
              <span className="text-[11px] text-[#adadb8]">soma de minutos</span>
            </div>
          </div>
        </div>

        {/* Filtros de plataforma, período, ordenação e busca em canal específico */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
          {/* Seletor Plataforma */}
          <div className="inline-flex rounded-md bg-[#0e0e10] p-1">
            {(['all', 'twitch', 'kick'] as const).map((tab) => {
              const active = platformFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPlatformFilter(tab)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-bold transition cursor-pointer',
                    active
                      ? tab === 'kick'
                        ? 'bg-[#53fc18] text-black'
                        : tab === 'twitch'
                          ? 'bg-[#9146ff] text-white'
                          : 'bg-[#2f2f35] text-white'
                      : 'text-[#adadb8] hover:text-white'
                  )}
                >
                  {tab === 'twitch' && <SiTwitch className="h-3 w-3" />}
                  {tab === 'kick' && <SiKick className="h-3 w-3" />}
                  {tab === 'all' ? 'Todas' : tab === 'twitch' ? 'Twitch' : 'Kick'}
                </button>
              );
            })}
          </div>

          {/* Período */}
          <select
            value={daysFilter}
            onChange={(e) => setDaysFilter(e.target.value as 'all' | '7' | '30' | '90')}
            aria-label="Período dos meus clipes"
            className="h-9 rounded-md bg-[#2f2f35] px-2.5 text-xs font-semibold text-[#efeff1] outline-none transition hover:bg-[#3a3a3d] cursor-pointer"
          >
            <option value="all">Todo o período</option>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
          </select>

          {/* Ordenação */}
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'date' | 'views' | 'velocity')}
            aria-label="Ordenar meus clipes"
            className="h-9 rounded-md bg-[#2f2f35] px-2.5 text-xs font-semibold text-[#efeff1] outline-none transition hover:bg-[#3a3a3d] cursor-pointer"
          >
            <option value="date">Mais recentes primeiro</option>
            <option value="views">Mais vistos</option>
            <option value="velocity">Mais virais (views/h)</option>
          </select>

          {/* Buscar meus clipes dentro de um canal específico (mesmo se não seguir) */}
          <form
            onSubmit={handleChannelSearchSubmit}
            className="flex min-w-[230px] flex-1 items-stretch"
          >
            <div className="relative flex flex-1 items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7a7a85]" />
              <input
                type="text"
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                placeholder="Filtrar ou buscar canal que você clipou (ex: gaules, coringa)..."
                className="h-9 w-full rounded-l-md border border-white/15 bg-[#0e0e10] pr-7 pl-8 text-xs text-[#efeff1] placeholder:text-[#7a7a85] outline-none focus:border-[#9146ff]"
              />
              {(channelInput || activeChannelQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setChannelInput('');
                    setActiveChannelQuery('');
                  }}
                  aria-label="Limpar filtro de canal"
                  className="absolute right-2 text-[#adadb8] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-9 shrink-0 rounded-r-md bg-[#9146ff] px-3 text-xs font-semibold text-white transition hover:bg-[#772ce8] cursor-pointer"
            >
              Buscar canal
            </button>
          </form>
        </div>

        {/* Caso o usuário não tenha conectado OAuth em uma das redes, permite informar seu @nick manualmente */}
        {(!identities.twitch?.connected || !identities.kick?.connected) && (
          <form
            onSubmit={handleManualIdentitySubmit}
            className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-white/[0.06] bg-[#0e0e10]/80 p-2.5 text-xs"
          >
            <span className="text-[#adadb8]">
              Buscar também pelo seu @nick de clipador:
            </span>
            {!identities.twitch?.connected && (
              <input
                type="text"
                value={manualTwitchNick}
                onChange={(e) => setManualTwitchNick(e.target.value)}
                placeholder="Seu nick na Twitch"
                className="h-7 rounded border border-white/10 bg-[#18181b] px-2.5 text-xs text-white placeholder:text-[#7a7a85] outline-none focus:border-[#9146ff]"
              />
            )}
            {!identities.kick?.connected && (
              <input
                type="text"
                value={manualKickNick}
                onChange={(e) => setManualKickNick(e.target.value)}
                placeholder="Seu nick na Kick"
                className="h-7 rounded border border-white/10 bg-[#18181b] px-2.5 text-xs text-white placeholder:text-[#7a7a85] outline-none focus:border-[#53fc18]"
              />
            )}
            <button
              type="submit"
              className="h-7 rounded bg-[#2f2f35] px-2.5 text-xs font-semibold text-white transition hover:bg-[#3a3a3d] cursor-pointer"
            >
              Aplicar
            </button>
          </form>
        )}
      </div>

      {/* Estado de Carregamento / Erro / Vazio / Grid */}
      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-white/10 bg-[#18181b] py-16 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#9146ff]" />
          <p className="text-sm font-semibold text-[#efeff1]">
            Buscando os clipes que você criou na Twitch e na Kick...
          </p>
          <p className="text-xs text-[#adadb8]">
            Verificando autoria nos seus canais seguidos e no seu perfil.
          </p>
        </div>
      ) : !hasAnyIdentity ? (
        <div className="rounded-lg border border-dashed border-white/15 bg-[#18181b] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#efeff1]">
            Conecte sua conta da Twitch ou da Kick para listar automaticamente os clipes que você fez
          </p>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-[#adadb8]">
            Ou digite seu @nick no campo acima junto com o canal que você clipou para localizar seus cortes.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <a
              href="/auth/twitch"
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#9146ff] px-4 text-xs font-semibold text-white transition hover:bg-[#772ce8]"
            >
              <SiTwitch className="h-3.5 w-3.5" />
              Conectar Twitch
            </a>
            <a
              href="/auth/kick"
              className="inline-flex h-9 items-center gap-2 rounded-md bg-[#53fc18] px-4 text-xs font-bold text-black transition hover:bg-[#45e010]"
            >
              <SiKick className="h-3.5 w-3.5" />
              Conectar Kick
            </a>
          </div>
        </div>
      ) : visibleClips.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/15 bg-[#18181b] px-6 py-12 text-center">
          <p className="text-sm font-semibold text-[#efeff1]">
            Nenhum clipe feito por você foi encontrado nos canais verificados
            {activeChannelQuery ? ` (canal "${activeChannelQuery}")` : ''}.
          </p>
          <p className="mx-auto mt-1.5 max-w-xl text-xs text-[#adadb8]">
            Dica: se você clipou um streamer que não está na sua lista de seguidos, digite o nome do canal no campo{' '}
            <strong className="text-white">&ldquo;Buscar canal&rdquo;</strong> acima para vasculhar até 500 clipes desse streamer.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-4 gap-y-8 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleClips.map((clip) => {
            const accent = PLATFORM_ACCENT[clip.platform];
            const isKick = clip.platform === 'kick';
            const isDownloading = Boolean(downloadingIds[clip.id]);

            return (
              <article key={`${clip.platform}:${clip.id}`} className="group flex min-w-0 flex-col">
                <PlatformHoverFrame platform={clip.platform}>
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    aria-label={`Assistir seu clipe: ${clip.title}`}
                    className="relative block aspect-video w-full overflow-hidden rounded-md bg-black text-left cursor-pointer"
                  >
                    <img
                      src={clip.thumbnail_url}
                      alt={clip.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 to-transparent" />

                    {/* Selo Plataforma + Duração */}
                    <span
                      className={cn(
                        'absolute top-2 left-2 inline-flex items-center gap-1 rounded-[4px] px-1.5 py-[1px] text-[11px] font-bold uppercase',
                        isKick ? 'bg-[#53fc18] text-black' : 'bg-[#9146ff] text-white'
                      )}
                    >
                      {isKick ? <SiKick className="h-2.5 w-2.5" /> : <SiTwitch className="h-2.5 w-2.5" />}
                      {isKick ? 'Kick' : 'Twitch'}
                    </span>

                    <span className="absolute top-2 right-2 rounded-[4px] bg-black/75 px-1.5 py-[1px] font-mono text-[12px] font-semibold tabular-nums text-white backdrop-blur-sm">
                      {formatClipBadgeClock(clip.duration)}
                    </span>

                    <span className="absolute bottom-2 left-2 rounded-[4px] bg-black/75 px-1.5 py-[1px] text-[12px] font-semibold tabular-nums text-white">
                      {formatCompactNumber(clip.view_count)} visualizações
                    </span>

                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
                      <span
                        className={cn(
                          'flex h-11 w-11 items-center justify-center rounded-full shadow-lg',
                          isKick ? 'bg-[#53fc18] text-black' : 'bg-[#9146ff] text-white'
                        )}
                      >
                        <Play className="ml-0.5 h-5 w-5 fill-current" />
                      </span>
                    </span>
                  </button>
                </PlatformHoverFrame>

                {/* Título do clipe */}
                <div className="mt-2.5 flex items-start gap-2.5">
                  <StreamerAvatar
                    src={clip.broadcaster_avatar}
                    name={clip.broadcaster_name}
                    platform={clip.platform}
                  />
                  <div className="min-w-0 flex-1">
                    <h3
                      title={clip.title}
                      className={cn(
                        'line-clamp-2 text-[14px] font-semibold leading-snug text-[#efeff1] transition-colors',
                        accent.groupHoverText
                      )}
                    >
                      {clip.title}
                    </h3>
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#53fc18]">
                      ✂️ Clipado por você ({clip.creator_name})
                    </span>
                  </div>
                </div>

                {/* Bloco explícito com os 3 dados pedidos: Canal clipado, Que dia e Quantos minutos */}
                <div className="mt-2.5 space-y-1.5 rounded-md border border-white/[0.08] bg-[#18181b] p-2.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#adadb8]">
                      <Tv className="h-3.5 w-3.5 shrink-0 text-[#bf94ff]" />
                      Canal clipado:
                    </span>
                    <a
                      href={clip.channel_url || clip.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        'inline-flex max-w-[170px] items-center gap-1 truncate font-semibold text-[#efeff1] transition-colors',
                        accent.hoverText
                      )}
                    >
                      <span className="truncate">{clip.broadcaster_name}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
                    </a>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#adadb8]">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-[#bf94ff]" />
                      Dia do clipe:
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#efeff1]">
                      {formatClipCreatedDay(clip.created_at)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[#adadb8]">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#53fc18]" />
                      Duração:
                    </span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-[#53fc18]">
                      {formatDurationInMinutesLabel(clip.duration)}
                    </span>
                  </div>

                  {clip.vod_offset != null && clip.vod_offset > 0 && (
                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[#adadb8]">
                        <Film className="h-3.5 w-3.5 shrink-0 text-[#adadb8]" />
                        Momento:
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#efeff1]">
                        {formatVodOffsetMinutesLabel(clip.vod_offset)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Botões de ação (Assistir, MP4, 9:16 e envio para TikTok/Reels/Shorts) */}
                <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onWatch(clip.id, clip.platform, clip.video_url)}
                    className={SECONDARY_BTN}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Assistir
                  </button>
                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => onDownload(clip)}
                    className={SECONDARY_BTN}
                  >
                    <Download className="h-3.5 w-3.5 text-[#53fc18]" />
                    {isDownloading ? '...' : 'MP4'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEditor(clip)}
                    title="Abrir no Editor Vertical 9:16"
                    className="inline-flex h-[30px] items-center justify-center gap-1.5 rounded-md bg-[#9146ff] text-[12px] font-bold text-white transition hover:bg-[#772ce8] cursor-pointer"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    9:16
                  </button>
                </div>

                {(onSendToTikTok || onSendToInstagram || onSendToYouTube) && (
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {onSendToTikTok && (
                      <button
                        type="button"
                        onClick={() => onSendToTikTok(clip)}
                        title="Publicar apenas no TikTok"
                        className={SECONDARY_BTN}
                      >
                        <SiTiktok className="h-3 w-3 shrink-0 text-[#25f4ee]" />
                        TikTok
                      </button>
                    )}
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Publicação direta no Instagram Reels — Em breve"
                      className="inline-flex h-[30px] items-center justify-center gap-1 rounded-md border border-white/[0.06] bg-[#1f1f24]/60 px-1.5 text-[10px] font-semibold text-zinc-500 opacity-75 cursor-not-allowed select-none"
                    >
                      <SiInstagram className="h-2.5 w-2.5 shrink-0 text-zinc-500" />
                      <span className="truncate">Em breve</span>
                    </button>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      title="Publicação direta no YouTube Shorts — Em breve"
                      className="inline-flex h-[30px] items-center justify-center gap-1 rounded-md border border-white/[0.06] bg-[#1f1f24]/60 px-1.5 text-[10px] font-semibold text-zinc-500 opacity-75 cursor-not-allowed select-none"
                    >
                      <SiYoutube className="h-2.5 w-2.5 shrink-0 text-zinc-500" />
                      <span className="truncate">Em breve</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
