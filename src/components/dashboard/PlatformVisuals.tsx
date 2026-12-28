'use client';

import React from 'react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';
import type { Platform } from '@/types/radar';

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
    frameBg: 'bg-[#141418]',
    hoverRing: 'group-hover:border-[#9146ff]/50',
    text: 'text-[#bf94ff]',
    hoverText: 'hover:text-[#bf94ff]',
    groupHoverText: 'group-hover:text-white',
    primaryBtn: 'bg-[#9146ff] text-white hover:bg-[#7c3aed]',
    pill: 'bg-[#9146ff]/12 text-[#c4a1ff]'
  },
  kick: {
    frameBg: 'bg-[#141418]',
    hoverRing: 'group-hover:border-[#53fc18]/45',
    text: 'text-[#53fc18]',
    hoverText: 'hover:text-[#53fc18]',
    groupHoverText: 'group-hover:text-white',
    primaryBtn: 'bg-[#53fc18] text-black hover:bg-[#45e010]',
    pill: 'bg-[#53fc18]/10 text-[#6dff3b]'
  }
};

/**
 * Moldura minimalista com borda fina translúcida e destaque sutil na cor da plataforma no hover.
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
        'relative overflow-hidden rounded-lg border border-white/[0.07] bg-[#141418] transition-colors duration-200',
        PLATFORM_ACCENT[platform].hoverRing,
        className
      )}
    >
      {children}
    </div>
  );
}

/** Selo circular discreto da plataforma sobre avatares */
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
        <SiKick className="h-[52%] w-[52%]" />
      ) : (
        <SiTwitch className="h-[52%] w-[52%]" />
      )}
    </span>
  );
}

/** Avatar enxuto com selo discreto da plataforma */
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
  const box = size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
  const badge = size === 'sm' ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5';

  return (
    <div className="relative shrink-0">
      {src ? (
        <img
          src={src}
          alt={name}
          className={cn(
            box,
            'rounded-full object-cover transition',
            offline && 'opacity-45 grayscale'
          )}
        />
      ) : (
        <div
          className={cn(
            box,
            'flex items-center justify-center rounded-full bg-white/[0.06] text-[10px] font-semibold text-zinc-300',
            offline && 'opacity-45'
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

export function BrandGradientText({ children }: { children: React.ReactNode }) {
  return <span className="text-white">{children}</span>;
}
