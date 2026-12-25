'use client';

import React from 'react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { Platform } from '@/types/radar';

/**
 * Paleta mesclada Twitch × Kick
 * - Fundo/superfícies neutras escuras (Twitch #0e0e10 / #18181b, Kick #0b0e0f / #191b1f)
 * - Roxo Twitch #9146ff e verde neon Kick #53fc18 como acentos de cada plataforma
 */
export const PLATFORM_ACCENT: Record<
  Platform,
  {
    frameBg: string;
    text: string;
    hoverText: string;
    groupHoverText: string;
    primaryBtn: string;
    pill: string;
  }
> = {
  twitch: {
    frameBg: 'bg-[#9146ff]',
    text: 'text-[#bf94ff]',
    hoverText: 'hover:text-[#bf94ff]',
    groupHoverText: 'group-hover:text-[#bf94ff]',
    primaryBtn: 'bg-[#9146ff] text-white hover:bg-[#772ce8]',
    pill: 'bg-[#9146ff]/15 text-[#bf94ff]'
  },
  kick: {
    frameBg: 'bg-[#53fc18]',
    text: 'text-[#53fc18]',
    hoverText: 'hover:text-[#53fc18]',
    groupHoverText: 'group-hover:text-[#53fc18]',
    primaryBtn: 'bg-[#53fc18] text-black hover:bg-[#45e010]',
    pill: 'bg-[#53fc18]/12 text-[#53fc18]'
  }
};

/**
 * Efeito clássico da Twitch: ao passar o mouse, a thumbnail se desloca para cima/direita
 * revelando uma "sombra sólida" na cor da plataforma (roxo Twitch ou verde Kick).
 * O elemento pai precisa ter a classe `group`.
 */
export function PlatformHoverFrame({
  platform,
  children,
  className,
  cornerColorClass = 'bg-[#0e0e10]'
}: {
  platform: Platform;
  children: React.ReactNode;
  className?: string;
  cornerColorClass?: string;
}) {
  return (
    <div className={cn('relative rounded-md', PLATFORM_ACCENT[platform].frameBg, className)}>
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute top-0 left-0 z-0 h-1.5 w-1.5 [clip-path:polygon(0_0,100%_0,0_100%)]',
          cornerColorClass
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute right-0 bottom-0 z-0 h-1.5 w-1.5 [clip-path:polygon(100%_0,100%_100%,0_100%)]',
          cornerColorClass
        )}
      />
      <div className="relative z-10 transition-transform duration-150 ease-out group-hover:translate-x-1.5 group-hover:-translate-y-1.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0">
        {children}
      </div>
    </div>
  );
}

/** Selo circular da plataforma (roxo Twitch / verde Kick) usado sobre avatares */
export function PlatformBadge({
  platform,
  className,
  ringClassName = 'ring-[#0e0e10]'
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
        platform === 'kick' ? 'bg-[#53fc18] text-black' : 'bg-[#9146ff] text-white',
        ringClassName,
        className
      )}
    >
      {platform === 'kick' ? (
        <SiKick className="h-[55%] w-[55%]" />
      ) : (
        <SiTwitch className="h-[55%] w-[55%]" />
      )}
    </span>
  );
}

/** Avatar do streamer com selo da plataforma no canto (estilo Twitch/Kick) */
export function StreamerAvatar({
  src,
  name,
  platform,
  size = 'md',
  offline = false,
  ringClassName
}: {
  src?: string | null;
  name: string;
  platform: Platform;
  size?: 'sm' | 'md';
  offline?: boolean;
  ringClassName?: string;
}) {
  const box = size === 'sm' ? 'h-[30px] w-[30px]' : 'h-10 w-10';
  const badge = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <div className="relative shrink-0">
      {src ? (
        <img
          src={src}
          alt={name}
          className={cn(
            box,
            'rounded-full object-cover transition',
            offline && 'opacity-60 grayscale'
          )}
        />
      ) : (
        <div
          className={cn(
            box,
            'flex items-center justify-center rounded-full bg-[#2f2f35] text-[11px] font-bold text-[#efeff1]',
            offline && 'opacity-60'
          )}
        >
          {name.slice(0, 2).toUpperCase()}
        </div>
      )}
      <PlatformBadge
        platform={platform}
        ringClassName={ringClassName}
        className={cn('absolute -right-0.5 -bottom-0.5', badge)}
      />
    </div>
  );
}

/** Texto em gradiente roxo Twitch → verde Kick para títulos de seção */
export function BrandGradientText({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-gradient-to-r from-[#bf94ff] to-[#53fc18] bg-clip-text text-transparent">
      {children}
    </span>
  );
}
