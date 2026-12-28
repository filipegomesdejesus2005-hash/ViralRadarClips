'use client';

import React, { useEffect, useState } from 'react';
import { Film, VideoOff } from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { FollowedChannel, LivestreamItem, Platform } from '@/types/radar';

export const PLATFORM_ACCENT: Record<
  Platform,
  {
    frameBg: string;
    hoverRing: string;
    text: string;
    hoverText: string;
    groupHoverText: string;
    primaryBtn: string;
    pill: string;
  }
> = {
  twitch: {
    frameBg: 'bg-[#111114]',
    hoverRing: 'group-hover:border-white/[0.14]',
    text: 'text-purple-300',
    hoverText: 'hover:text-purple-300',
    groupHoverText: 'group-hover:text-white',
    primaryBtn: 'bg-purple-500/20 text-purple-200 border border-purple-500/30 hover:bg-purple-500/30',
    pill: 'bg-purple-500/15 text-purple-300 border border-purple-500/25'
  },
  kick: {
    frameBg: 'bg-[#111114]',
    hoverRing: 'group-hover:border-white/[0.14]',
    text: 'text-emerald-300',
    hoverText: 'hover:text-emerald-300',
    groupHoverText: 'group-hover:text-white',
    primaryBtn: 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30 hover:bg-emerald-500/30',
    pill: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
  }
};

/**
 * Moldura Dark SaaS com borda translúcida sutil e realce limpo no hover.
 */
export function PlatformHoverFrame({
  platform,
  children,
  className
}: {
  platform: Platform;
  children: React.ReactNode;
  className?: string;
  cornerColorClass?: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-white/[0.06] bg-[#111114] transition-colors duration-200 group-hover:border-white/[0.12]',
        PLATFORM_ACCENT[platform].hoverRing,
        className
      )}
    >
      {children}
    </div>
  );
}

/** Pill semântica translúcida da plataforma (Twitch roxo suave / Kick esmeralda suave) */
export function PlatformSemanticPill({
  platform,
  compact = false,
  className
}: {
  platform: Platform;
  compact?: boolean;
  className?: string;
}) {
  const isKick = platform === 'kick';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-medium',
        compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-[11px] leading-tight',
        PLATFORM_ACCENT[platform].pill,
        className
      )}
    >
      {isKick ? <SiKick className="h-2.5 w-2.5 shrink-0" /> : <SiTwitch className="h-2.5 w-2.5 shrink-0" />}
      <span>{isKick ? 'Kick' : 'Twitch'}</span>
    </span>
  );
}

/** Selo circular discreto da plataforma sobre avatares */
export function PlatformBadge({
  platform,
  className,
  ringClassName = 'ring-[#111114]'
}: {
  platform: Platform;
  className?: string;
  ringClassName?: string;
}) {
  return (
    <span
      title={platform === 'kick' ? 'Kick' : 'Twitch'}
      className={cn(
        'flex items-center justify-center rounded-full ring-2',
        platform === 'kick'
          ? 'bg-emerald-500 text-zinc-950'
          : 'bg-purple-500 text-white',
        ringClassName,
        className
      )}
    >
      {platform === 'kick' ? (
        <SiKick className="h-[52%] w-[52%]" />
      ) : (
        <SiTwitch className="h-[52%] w-[52%]" />
      )}
    </span>
  );
}

/** Avatar resiliente (com tratamento de onError) e suporte a selo único ou duplo (multistream) */
export function StreamerAvatar({
  src,
  name,
  platform,
  platforms,
  size = 'md',
  offline = false,
  ringClassName = 'ring-[#111114]'
}: {
  src?: string | null;
  name: string;
  platform: Platform;
  platforms?: Platform[];
  size?: 'sm' | 'md';
  offline?: boolean;
  ringClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  const showImg = Boolean(src && failedSrc !== src);
  const box = size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
  const badge = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5';
  const badgeList = platforms && platforms.length > 1 ? platforms : [platform];

  return (
    <div className="relative shrink-0">
      {showImg ? (
        <img
          src={src!}
          alt={name}
          onError={() => setFailedSrc(src || '__err__')}
          className={cn(
            box,
            'rounded-full object-cover ring-1 ring-white/10 transition',
            offline && 'opacity-65 grayscale-[55%]'
          )}
        />
      ) : (
        <div
          className={cn(
            box,
            'flex items-center justify-center rounded-full bg-[#18181B] text-[10px] font-semibold text-zinc-300 ring-1 ring-white/[0.08]',
            offline && 'opacity-70 text-zinc-400'
          )}
        >
          {(name || '?').slice(0, 2).toUpperCase()}
        </div>
      )}

      {badgeList.length > 1 ? (
        <div className="absolute -right-1 -bottom-0.5 flex items-center -space-x-1">
          {badgeList.map((p) => (
            <PlatformBadge
              key={p}
              platform={p}
              ringClassName={ringClassName}
              className={badge}
            />
          ))}
        </div>
      ) : (
        <PlatformBadge
          platform={badgeList[0]}
          ringClassName={ringClassName}
          className={cn('absolute -right-0.5 -bottom-0.5', badge)}
        />
      )}
    </div>
  );
}

/**
 * Thumbnail 16:9 resiliente: nunca exibe ícone de imagem quebrada do navegador nem distorce.
 * Quando offline ou com falha de carregamento, renderiza fundo escuro neutro com avatar borrado opcional + ícone discreto.
 */
export function ResilientThumbnail({
  src,
  alt,
  fallbackAvatar,
  kind = 'stream',
  offline = false,
  imgClassName
}: {
  src?: string | null;
  alt: string;
  fallbackAvatar?: string | null;
  kind?: 'stream' | 'clip';
  offline?: boolean;
  imgClassName?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  useEffect(() => {
    setAvatarError(false);
  }, [fallbackAvatar]);

  const hasValidThumb = Boolean(src && !imgError && !offline);
  const hasValidAvatar = Boolean(fallbackAvatar && !avatarError);

  if (hasValidThumb) {
    return (
      <img
        src={src!}
        alt={alt}
        loading="lazy"
        onError={() => setImgError(true)}
        className={cn(
          'aspect-video h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
          imgClassName
        )}
      />
    );
  }

  return (
    <div className="relative flex aspect-video h-full w-full items-center justify-center overflow-hidden bg-[#111114]">
      {hasValidAvatar && (
        <img
          src={fallbackAvatar!}
          alt=""
          aria-hidden="true"
          onError={() => setAvatarError(true)}
          className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-2xl saturate-50"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.03)_0%,rgba(9,9,11,0.75)_100%)]" />
      <div className="relative z-10 flex flex-col items-center gap-1.5 text-zinc-500">
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.07] bg-[#18181B]/90 text-zinc-400">
          {kind === 'clip' ? (
            <Film className="h-3.5 w-3.5" />
          ) : (
            <VideoOff className="h-3.5 w-3.5" />
          )}
        </span>
        <span className="text-[11px] font-medium text-zinc-500">
          {offline ? 'Canal offline' : 'Prévia indisponível'}
        </span>
      </div>
    </div>
  );
}

export function BrandGradientText({ children }: { children: React.ReactNode }) {
  return <span className="text-white">{children}</span>;
}

/** Normalização conservadora de identidade para agrupar multistream confiável (Twitch + Kick) */
export function normalizeStreamerIdentityKey(slug?: string | null, name?: string | null): {
  slugKey: string;
  nameKey: string;
} {
  const slugKey = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const nameKey = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return { slugKey, nameKey };
}

export function isReliableMultistreamMatch(
  a: { platform: Platform; slug?: string | null; name?: string | null },
  b: { platform: Platform; slug?: string | null; name?: string | null }
): boolean {
  if (a.platform === b.platform) return false;
  const ka = normalizeStreamerIdentityKey(a.slug, a.name);
  const kb = normalizeStreamerIdentityKey(b.slug, b.name);
  if (ka.slugKey.length >= 2 && ka.slugKey === kb.slugKey) {
    return true;
  }
  if (ka.nameKey.length >= 4 && ka.nameKey === kb.nameKey) {
    return true;
  }
  return false;
}

export interface GroupedFollowedChannel {
  key: string;
  primary: FollowedChannel;
  platforms: Platform[];
  byPlatform: Partial<Record<Platform, FollowedChannel>>;
  is_live: boolean;
  total_viewer_count: number;
}

export function groupFollowedChannelsForDisplay(
  channels: FollowedChannel[]
): GroupedFollowedChannel[] {
  const groups: GroupedFollowedChannel[] = [];

  for (const ch of channels) {
    const slug = ch.slug || ch.login || '';
    const match = groups.find(
      (g) =>
        !g.byPlatform[ch.platform] &&
        isReliableMultistreamMatch(
          {
            platform: g.primary.platform,
            slug: g.primary.slug || g.primary.login,
            name: g.primary.name
          },
          { platform: ch.platform, slug, name: ch.name }
        )
    );

    if (match) {
      match.byPlatform[ch.platform] = ch;
      if (!match.platforms.includes(ch.platform)) {
        match.platforms.push(ch.platform);
      }
      match.is_live = Boolean(match.is_live || ch.is_live);
      match.total_viewer_count =
        (match.byPlatform.twitch?.is_live ? Number(match.byPlatform.twitch.viewer_count || 0) : 0) +
        (match.byPlatform.kick?.is_live ? Number(match.byPlatform.kick.viewer_count || 0) : 0);
      // Prefere avatar/dados do canal que estiver ao vivo ou com maior audiência
      if (
        (ch.is_live && !match.primary.is_live) ||
        (!match.primary.avatar && ch.avatar)
      ) {
        match.primary = ch;
      }
      match.key = `multi:${normalizeStreamerIdentityKey(slug, ch.name).slugKey || slug}`;
    } else {
      groups.push({
        key: `${ch.platform}:${slug}`,
        primary: ch,
        platforms: [ch.platform],
        byPlatform: { [ch.platform]: ch },
        is_live: Boolean(ch.is_live),
        total_viewer_count: ch.is_live ? Number(ch.viewer_count || 0) : 0
      });
    }
  }

  return groups.sort((a, b) => {
    if (a.is_live !== b.is_live) return a.is_live ? -1 : 1;
    if (a.is_live && b.is_live && b.total_viewer_count !== a.total_viewer_count) {
      return b.total_viewer_count - a.total_viewer_count;
    }
    return a.primary.name.localeCompare(b.primary.name, 'pt-BR');
  });
}

export interface GroupedLivestreamItem {
  key: string;
  primary: LivestreamItem;
  platforms: Platform[];
  byPlatform: Partial<Record<Platform, LivestreamItem>>;
  is_live: boolean;
  total_viewer_count: number;
}

export function groupLivestreamsForDisplay(
  streams: LivestreamItem[]
): GroupedLivestreamItem[] {
  const groups: GroupedLivestreamItem[] = [];

  for (const st of streams) {
    const match = groups.find(
      (g) =>
        Boolean(g.is_live) === Boolean(st.is_live) &&
        !g.byPlatform[st.platform] &&
        isReliableMultistreamMatch(
          {
            platform: g.primary.platform,
            slug: g.primary.slug,
            name: g.primary.streamer_name
          },
          {
            platform: st.platform,
            slug: st.slug,
            name: st.streamer_name
          }
        )
    );

    if (match) {
      match.byPlatform[st.platform] = st;
      if (!match.platforms.includes(st.platform)) {
        match.platforms.push(st.platform);
      }
      match.total_viewer_count =
        Number(match.byPlatform.twitch?.viewer_count || 0) +
        Number(match.byPlatform.kick?.viewer_count || 0);

      // Usa como primário o stream com thumbnail válida e maior público
      const currHasThumb = Boolean(st.thumbnail_url);
      const prevHasThumb = Boolean(match.primary.thumbnail_url);
      if (
        (currHasThumb && !prevHasThumb) ||
        (currHasThumb === prevHasThumb &&
          Number(st.viewer_count || 0) > Number(match.primary.viewer_count || 0))
      ) {
        match.primary = st;
      }
      match.key = `multi:${normalizeStreamerIdentityKey(st.slug, st.streamer_name).slugKey || st.slug}`;
    } else {
      groups.push({
        key: `${st.platform}:${st.slug || st.id}`,
        primary: st,
        platforms: [st.platform],
        byPlatform: { [st.platform]: st },
        is_live: Boolean(st.is_live),
        total_viewer_count: Number(st.viewer_count || 0)
      });
    }
  }

  return groups.sort((a, b) => {
    if (a.is_live !== b.is_live) return a.is_live ? -1 : 1;
    return b.total_viewer_count - a.total_viewer_count;
  });
}
