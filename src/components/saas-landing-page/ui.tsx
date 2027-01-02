import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const surfaces = {
  plain: 'bg-transparent',
  tinted: 'bg-[#0A100F]/80 border-y border-white/[0.05]'
} as const;

export const text = {
  h3: 'text-lg font-semibold tracking-tight text-[#F4F7F6]',
  body: 'text-sm/6 text-[#94A39F]',
  lead: 'text-base text-pretty text-[#94A39F] sm:text-lg'
} as const;

export function Section({
  id,
  tone = 'plain',
  className,
  children
}: {
  id?: string;
  tone?: keyof typeof surfaces;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        'w-full scroll-mt-20 px-4 py-18 sm:px-6 md:py-24 lg:px-8',
        surfaces[tone],
        className
      )}
    >
      <div className="mx-auto w-full max-w-7xl">{children}</div>
    </section>
  );
}

export function SectionHeader({
  title,
  description,
  action,
  align = 'split',
  className
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  align?: 'split' | 'center' | 'stack';
  className?: string;
}) {
  const heading = (
    <h2 className="text-3xl font-semibold tracking-tight text-balance text-[#F4F7F6] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
      {title}
    </h2>
  );

  if (align === 'split') {
    return (
      <div
        className={cn(
          'flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-14',
          className
        )}
      >
        <div className="max-w-2xl">{heading}</div>
        {description || action ? (
          <div className="flex max-w-md flex-col items-start gap-5">
            {description ? <p className={text.lead}>{description}</p> : null}
            {action}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex max-w-2xl flex-col gap-4',
        align === 'center' && 'mx-auto items-center text-center',
        className
      )}
    >
      {heading}
      {description ? <p className={text.lead}>{description}</p> : null}
      {action}
    </div>
  );
}

const buttonVariants = {
  solid:
    'bg-gradient-to-r from-[#7C3AED] to-[#8B5CF6] text-white shadow-[0_0_24px_rgba(124,58,237,0.32)] hover:brightness-110 ring-1 ring-violet-400/30',
  emerald:
    'bg-emerald-500 text-zinc-950 font-semibold shadow-[0_0_24px_rgba(16,185,129,0.28)] hover:bg-emerald-400',
  outline:
    'bg-[#0E1514]/90 text-[#F4F7F6] ring-1 ring-white/[0.1] hover:bg-[#141E1C] hover:ring-emerald-400/30'
} as const;

export function Button({
  href,
  onClick,
  variant = 'solid',
  className,
  children
}: {
  href: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  variant?: keyof typeof buttonVariants;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      className={cn(
        'relative inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4.5 py-2.5 text-sm font-medium transition duration-150 active:scale-[0.98]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400',
        buttonVariants[variant],
        className
      )}
    >
      {children}
    </a>
  );
}
