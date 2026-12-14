"use client";

import { wrap } from "motion";
import {
  AnimatePresence,
  motion,
  useAnimationFrame,
  useReducedMotion,
} from "motion/react";
import type { ComponentType } from "react";
import { useId, useRef, useState } from "react";
import {
  SiDiscord,
  SiInstagram,
  SiKick,
  SiTiktok,
  SiTwitch,
  SiX,
  SiYoutube,
  SiYoutubeshorts,
} from "react-icons/si";
import { cn } from "@/lib/utils";
import { Button, text } from "@/components/saas-landing-page/ui";

type Point = { x: number; y: number };

type DiagramNode = Point & {
  name: string;
  slug: string;
  Icon: ComponentType<{ className?: string }>;
  iconClassName: string;
};

type Trace = { id: string; d: string };

type Offshoot = Point & { dx: number; dy: number };

type DiagramLabel = Point & { text: string; variant: "pill" | "note" };

type DiagramLayout = {
  canvas: { w: number; h: number };
  hub: Point;
  traces: Trace[];
  junctions: Point[];
  offshoots: Offshoot[];
  nodes: DiagramNode[];
  labels: DiagramLabel[];
};

const TOOLS = {
  twitch: {
    name: "Twitch",
    slug: "twitch",
    Icon: SiTwitch,
    iconClassName: "text-[#9146FF]",
  },
  kick: {
    name: "Kick",
    slug: "kick",
    Icon: SiKick,
    iconClassName: "text-[#22c55e] dark:text-[#53FC18]",
  },
  discord: {
    name: "Discord",
    slug: "discord",
    Icon: SiDiscord,
    iconClassName: "text-[#5865F2]",
  },
  youtubeLive: {
    name: "YouTube",
    slug: "youtube-live",
    Icon: SiYoutube,
    iconClassName: "text-[#FF0000]",
  },
  tiktok: {
    name: "TikTok",
    slug: "tiktok",
    Icon: SiTiktok,
    iconClassName: "text-neutral-900 dark:text-white",
  },
  shorts: {
    name: "YouTube Shorts",
    slug: "youtube-shorts",
    Icon: SiYoutubeshorts,
    iconClassName: "text-[#FF0000]",
  },
  x: {
    name: "X (Twitter)",
    slug: "twitter-x",
    Icon: SiX,
    iconClassName: "text-neutral-900 dark:text-white",
  },
  instagram: {
    name: "Instagram Reels",
    slug: "instagram",
    Icon: SiInstagram,
    iconClassName: "text-[#E4405F]",
  },
} satisfies Record<string, Omit<DiagramNode, "x" | "y">>;

const WIDE_LAYOUT: DiagramLayout = {
  canvas: { w: 1200, h: 400 },
  hub: { x: 600, y: 200 },
  traces: [
    { id: "left-main", d: "M 150 200 H 554" },
    { id: "right-main", d: "M 646 200 H 1050" },
    { id: "upper", d: "M 200 88 H 1000" },
    { id: "hub-riser", d: "M 600 154 V 88" },
    { id: "col-left", d: "M 200 88 V 306" },
    { id: "col-right", d: "M 1000 88 V 306" },
    { id: "kick-branch", d: "M 264 200 V 232" },
    { id: "shorts-branch", d: "M 936 200 V 232" },
  ],
  junctions: [
    { x: 200, y: 88 },
    { x: 264, y: 200 },
    { x: 200, y: 200 },
    { x: 600, y: 88 },
    { x: 936, y: 200 },
    { x: 1000, y: 200 },
    { x: 1000, y: 88 },
  ],
  offshoots: [
    { x: 320, y: 88, dx: 0, dy: -12 },
    { x: 390, y: 88, dx: 0, dy: 12 },
    { x: 810, y: 88, dx: 0, dy: -12 },
    { x: 880, y: 88, dx: 0, dy: 12 },
    { x: 330, y: 200, dx: 0, dy: -12 },
    { x: 410, y: 200, dx: 0, dy: 12 },
    { x: 790, y: 200, dx: 0, dy: -12 },
    { x: 870, y: 200, dx: 0, dy: 12 },
    { x: 200, y: 140, dx: -12, dy: 0 },
    { x: 200, y: 260, dx: 12, dy: 0 },
    { x: 1000, y: 140, dx: 12, dy: 0 },
    { x: 1000, y: 260, dx: -12, dy: 0 },
  ],
  nodes: [
    { ...TOOLS.twitch, x: 200, y: 88 },
    { ...TOOLS.kick, x: 120, y: 200 },
    { ...TOOLS.discord, x: 264, y: 248 },
    { ...TOOLS.youtubeLive, x: 200, y: 328 },
    { ...TOOLS.tiktok, x: 1000, y: 88 },
    { ...TOOLS.shorts, x: 936, y: 248 },
    { ...TOOLS.x, x: 1080, y: 200 },
    { ...TOOLS.instagram, x: 1000, y: 328 },
  ],
  labels: [
    { text: "Twitch & Kick", variant: "pill", x: 432, y: 88 },
    { text: "Cortes 9:16", variant: "pill", x: 768, y: 88 },
    { text: "Lives e clipes ao vivo", variant: "note", x: 408, y: 248 },
    { text: "TikTok, Reels e Shorts", variant: "note", x: 792, y: 248 },
  ],
};

const NARROW_COLUMNS = [60, 140, 220, 300];

const NARROW_LAYOUT: DiagramLayout = {
  canvas: { w: 360, h: 440 },
  hub: { x: 180, y: 220 },
  traces: [
    ...NARROW_COLUMNS.map((x) => ({
      id: `in-${x}`,
      d: `M ${x} 48 V 120 H 180 V 190`,
    })),
    ...NARROW_COLUMNS.map((x) => ({
      id: `out-${x}`,
      d: `M 180 250 V 320 H ${x} V 392`,
    })),
  ],
  junctions: [
    { x: 60, y: 120 },
    { x: 300, y: 120 },
    { x: 60, y: 320 },
    { x: 300, y: 320 },
  ],
  offshoots: [
    { x: 100, y: 120, dx: 0, dy: 10 },
    { x: 260, y: 120, dx: 0, dy: -10 },
    { x: 100, y: 320, dx: 0, dy: -10 },
    { x: 260, y: 320, dx: 0, dy: 10 },
  ],
  nodes: [
    { ...TOOLS.twitch, x: 60, y: 48 },
    { ...TOOLS.kick, x: 140, y: 48 },
    { ...TOOLS.discord, x: 220, y: 48 },
    { ...TOOLS.youtubeLive, x: 300, y: 48 },
    { ...TOOLS.tiktok, x: 60, y: 392 },
    { ...TOOLS.shorts, x: 140, y: 392 },
    { ...TOOLS.x, x: 220, y: 392 },
    { ...TOOLS.instagram, x: 300, y: 392 },
  ],
  labels: [
    { text: "Twitch & Kick", variant: "pill", x: 180, y: 120 },
    { text: "Cortes 9:16", variant: "pill", x: 180, y: 320 },
    { text: "Lives ao vivo", variant: "note", x: 270, y: 162 },
    { text: "TikTok, Reels e Shorts", variant: "note", x: 270, y: 278 },
  ],
};

const NAV_LINKS = [
  { href: "#features", label: "Recursos" },
  { href: "#how-it-works", label: "Como funciona" },
  { href: "#customers", label: "Para Clipadores" },
  { href: "#pricing", label: "Beta Gratuito" },
  { href: "#faq", label: "FAQ" },
] as const;

function pct(canvas: DiagramLayout["canvas"], point: Point) {
  return {
    left: `${(point.x / canvas.w) * 100}%`,
    top: `${(point.y / canvas.h) * 100}%`,
  };
}

function HubGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"
        className="fill-white"
      />
    </svg>
  );
}

function LogoMark({ node }: { node: DiagramNode }) {
  const Icon = node.Icon;
  return <Icon className={cn("size-[54%]", node.iconClassName)} />;
}

function Wordmark() {
  return (
    <a
      href="#top"
      aria-label="Página inicial do Viral Radar"
      className="inline-flex items-center gap-2 rounded-full text-(--folio-ink) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--folio-ink)"
    >
      <span className="grid size-6 place-items-center rounded-md bg-linear-to-b from-[#9146FF] to-(--folio-blue)">
        <HubGlyph className="size-3.5" />
      </span>
      <span className="text-sm font-medium tracking-tight">Viral Radar</span>
    </a>
  );
}

function NavBar({ onQuickEnter }: { onQuickEnter: () => void }) {
  const [open, setOpen] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  return (
    <header className="relative z-20">
      <nav
        aria-label="Navegação principal"
        className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-4 py-4 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:px-8"
      >
        <Wordmark />
        <ul role="list" className="hidden items-center gap-7 lg:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="text-sm text-(--folio-muted) hover:text-(--folio-ink) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--folio-ink)"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="hidden items-center gap-2 justify-self-end lg:flex">
          <button
            type="button"
            onClick={onQuickEnter}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-4 text-sm font-medium text-(--folio-muted) transition hover:text-(--folio-ink)"
          >
            Testar painel
          </button>
          <Button href="/auth/twitch" variant="outline">
            <SiTwitch className="mr-1.5 size-4 text-[#9146FF]" />
            Entrar
          </Button>
        </div>
        <button
          type="button"
          className="relative -mr-3.5 grid size-11 place-items-center justify-self-end rounded-md text-(--folio-ink) focus-visible:outline-2 focus-visible:outline-(--folio-ink) lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="sr-only">{open ? "Fechar menu" : "Abrir menu"}</span>
          <span aria-hidden="true" className="flex w-4 flex-col gap-1">
            <span
              className={cn(
                "h-px w-full bg-current",
                open && "translate-y-1 rotate-45",
              )}
            />
            <span
              className={cn("h-px w-full bg-current", open && "opacity-0")}
            />
            <span
              className={cn(
                "h-px w-full bg-current",
                open && "-translate-y-1 -rotate-45",
              )}
            />
          </span>
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 size-[max(100%,2.75rem)] -translate-1/2 pointer-fine:hidden"
          />
        </button>
      </nav>
      <AnimatePresence>
        {open ? (
          <motion.div
            id="mobile-nav"
            initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="border-t border-black/6 bg-(--folio-paper) px-4 py-4 lg:hidden dark:border-white/8"
          >
            <ul role="list" className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center rounded-xl px-3 text-base text-(--folio-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--folio-ink)"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button href="/auth/twitch" variant="solid">
                <SiTwitch className="mr-1.5 size-4" />
                Entrar com Twitch
              </Button>
              <Button href="/auth/kick" variant="outline">
                <SiKick className="mr-1.5 size-4 text-[#22c55e]" />
                Entrar com Kick
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

function ConnectionLayer({ layout }: { layout: DiagramLayout }) {
  const uid = useId();
  const shouldReduceMotion = useReducedMotion();
  const beamRefs = useRef<(SVGPathElement | null)[]>([]);
  const sparkRefs = useRef<(SVGPathElement | null)[]>([]);
  const offsets = useRef<number[]>([]);

  useAnimationFrame((_, delta) => {
    if (shouldReduceMotion) {
      return;
    }

    beamRefs.current.forEach((el, index) => {
      if (!el) {
        return;
      }
      const length = el.getTotalLength();
      if (length === 0) {
        return;
      }
      const current = offsets.current[index] ?? 0;
      const next = wrap(0, length, current - (length * delta) / 3600);
      offsets.current[index] = next;
      el.style.strokeDashoffset = `${next}`;

      const spark = sparkRefs.current[index];
      if (spark) {
        spark.style.strokeDashoffset = `${wrap(0, length, next + length * 0.38)}`;
      }
    });
  });

  return (
    <svg
      viewBox={`0 0 ${layout.canvas.w} ${layout.canvas.h}`}
      className="pointer-events-none absolute inset-0 size-full"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <filter id={`${uid}-glow`} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {layout.traces.map((trace) => (
        <path
          key={`${trace.id}-glow`}
          d={trace.d}
          className="stroke-[#9146FF]/20 dark:stroke-[#9146FF]/30"
          strokeWidth={7}
          strokeLinecap="round"
        />
      ))}

      {layout.traces.map((trace) => (
        <path
          key={`${trace.id}-base`}
          d={trace.d}
          className="stroke-(--folio-line)"
          strokeWidth={1.25}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {layout.offshoots.map((tick, index) => (
        <path
          key={`tick-${index}`}
          d={`M ${tick.x} ${tick.y} l ${tick.dx} ${tick.dy}`}
          className="stroke-(--folio-line)"
          strokeWidth={1.15}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {layout.junctions.map((pad, index) => (
        <circle
          key={`pad-${index}`}
          cx={pad.x}
          cy={pad.y}
          r={3}
          className="fill-(--folio-paper) stroke-(--folio-line)"
          strokeWidth={1.15}
        />
      ))}

      {shouldReduceMotion
        ? null
        : layout.traces.map((trace, index) => (
            <g key={`${trace.id}-beams`}>
              <path
                ref={(node) => {
                  beamRefs.current[index] = node;
                }}
                d={trace.d}
                className="stroke-[#9146FF] dark:stroke-[#a78bfa]"
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray="22 190"
                filter={`url(#${uid}-glow)`}
              />
              <path
                ref={(node) => {
                  sparkRefs.current[index] = node;
                }}
                d={trace.d}
                className="stroke-[#22c55e] dark:stroke-[#53FC18]"
                strokeWidth={1.35}
                strokeLinecap="round"
                strokeDasharray="7 205"
              />
            </g>
          ))}
    </svg>
  );
}

function DiagramCanvas({
  layout,
  className,
}: {
  layout: DiagramLayout;
  className?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const { canvas } = layout;

  return (
    <div
      className={cn("relative w-full", className)}
      style={{ aspectRatio: `${canvas.w} / ${canvas.h}` }}
    >
      <ConnectionLayer layout={layout} />

      {layout.labels.map((label) =>
        label.variant === "pill" ? (
          <span
            key={label.text}
            className="absolute z-10 inline-flex -translate-x-1/2 -translate-y-1/2 rounded-full bg-(--folio-card) px-2.5 py-1 text-[0.6875rem] text-(--folio-muted) ring-1 ring-black/8 dark:ring-white/10"
            style={pct(canvas, label)}
          >
            {label.text}
          </span>
        ) : (
          <p
            key={label.text}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-[0.6875rem] whitespace-nowrap text-(--folio-muted)"
            style={pct(canvas, label)}
          >
            {label.text}
          </p>
        ),
      )}

      <div
        className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
        style={pct(canvas, layout.hub)}
      >
        <div className="grid size-14 place-items-center rounded-2xl bg-linear-to-b from-[#9146FF] to-(--folio-blue) shadow-[0_8px_20px_-8px_#9146FF] sm:size-16 dark:shadow-none">
          <HubGlyph className="size-7 sm:size-8" />
        </div>
      </div>

      {layout.nodes.map((node) => (
        <a
          key={node.slug}
          href={`#${node.slug}`}
          aria-label={node.name}
          title={node.name}
          className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--folio-ink)"
          style={pct(canvas, node)}
        >
          <motion.span
            whileHover={shouldReduceMotion ? undefined : { y: -3 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="grid size-10 place-items-center rounded-xl bg-(--folio-card) shadow-[0_8px_18px_-10px_oklch(0_0_0/0.28)] ring-1 ring-black/6 sm:size-11 dark:shadow-none dark:inset-ring dark:ring-white/10 dark:inset-ring-white/6"
          >
            <LogoMark node={node} />
          </motion.span>
        </a>
      ))}
    </div>
  );
}

function Diagram() {
  return (
    <figure className="relative mx-auto mt-10 w-full max-w-6xl px-2 sm:px-4">
      <DiagramCanvas
        layout={NARROW_LAYOUT}
        className="mx-auto max-w-sm md:hidden"
      />
      <DiagramCanvas layout={WIDE_LAYOUT} className="max-md:hidden" />
      <figcaption className="sr-only">
        Lives e clipes da Twitch e da Kick entram no Viral Radar e saem em
        cortes 9:16 prontos para TikTok, Instagram Reels e YouTube Shorts.
      </figcaption>
    </figure>
  );
}

export function Hero() {
  const [entering, setEntering] = useState(false);

  async function handleQuickEnter() {
    if (entering) return;
    setEntering(true);
    try {
      const res = await fetch("/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "", platform: "all" }),
      });
      const data = await res.json();
      window.location.href = data.redirectTo || "/dashboard";
    } catch {
      setEntering(false);
    }
  }

  return (
    <div
      id="top"
      className="relative isolate w-full overflow-x-clip bg-(--folio-paper) text-(--folio-ink) antialiased scheme-light [--folio-blue:#6d28d9] [--folio-card:#ffffff] [--folio-ink:#1a1a1a] [--folio-line:#cfcfc8] [--folio-muted:#5f5f5b] [--folio-paper:#fafaf7] selection:bg-(--folio-blue)/15 selection:text-(--folio-ink) dark:scheme-dark dark:[--folio-card:#1c1c1a] dark:[--folio-ink:#f4f4f0] dark:[--folio-line:#3f3f3a] dark:[--folio-muted:#a8a89f] dark:[--folio-paper:#0e0e0c]"
    >
      <NavBar onQuickEnter={handleQuickEnter} />

      <section
        aria-labelledby="folio-hero-heading"
        className="relative px-4 pt-16 sm:px-6 sm:pt-24 lg:px-8"
      >
        <div className="flex flex-col items-center gap-5 sm:gap-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-(--folio-card) px-3.5 py-1.5 text-xs font-medium text-(--folio-muted) ring-1 ring-black/8 dark:ring-white/10">
            <SiTwitch className="size-3.5 text-[#9146FF]" />
            <SiKick className="size-3.5 text-[#22c55e] dark:text-[#53FC18]" />
            <span>100% Gratuito · Beta Aberto para Clipadores</span>
          </div>

          <h1
            id="folio-hero-heading"
            className="text-center text-4xl font-medium tracking-tight text-balance sm:text-5xl lg:text-6xl"
          >
            Cortes da Twitch e Kick <br className="max-sm:hidden" />
            prontos para postar em segundos
          </h1>
          <p className={cn(text.lead, "max-w-[52ch] text-center")}>
            Monitore lives e clipes que estão explodindo na Twitch e na Kick,
            edite no formato vertical 9:16 direto no navegador e publique rápido
            no TikTok, Instagram Reels e YouTube Shorts.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button href="/auth/twitch" variant="solid">
              <SiTwitch className="mr-2 size-4 text-[#a78bfa]" />
              Entrar com Twitch
            </Button>
            <Button href="/auth/kick" variant="outline">
              <SiKick className="mr-2 size-4 text-[#22c55e] dark:text-[#53FC18]" />
              Entrar com Kick
            </Button>
            <button
              type="button"
              onClick={handleQuickEnter}
              disabled={entering}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-4 text-sm font-medium text-(--folio-muted) underline-offset-4 hover:text-(--folio-ink) hover:underline disabled:opacity-60"
            >
              {entering ? "Abrindo painel..." : "Acessar painel sem login →"}
            </button>
          </div>
        </div>
      </section>

      <section
        aria-label="Como o Viral Radar transforma lives da Twitch e Kick em cortes"
        className="pb-12 md:pb-20"
      >
        <Diagram />
      </section>
    </div>
  );
}
