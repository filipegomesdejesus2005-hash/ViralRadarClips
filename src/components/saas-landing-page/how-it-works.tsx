"use client";

import type { ReactNode, SVGProps } from "react";
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from "react-icons/si";
import { cn } from "@/lib/utils";
import {
  Section,
  SectionHeader,
  text,
} from "@/components/saas-landing-page/ui";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function PlusIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M5 12H19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 5V19"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CursorIcon({ size = 24, className, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      fill="none"
      viewBox="0 0 24 24"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        fill="currentColor"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M3.823 10.172c-.698-2.793-1.047-4.189-.666-5.162A3.27 3.27 0 0 1 5.01 3.157c.973-.381 2.37-.032 5.162.666l5.344 1.336c2.382.595 3.573.893 4.056 1.223a3.272 3.272 0 0 1 .196 5.261c-.458.365-1.623.75-3.954 1.52-.419.14-.628.208-.817.3a3.27 3.27 0 0 0-1.535 1.534c-.09.189-.16.398-.298.817-.771 2.33-1.156 3.497-1.52 3.954a3.272 3.272 0 0 1-5.262-.196c-.33-.483-.628-1.674-1.223-4.056z"
      />
    </svg>
  );
}

const features = [
  {
    title: "Conecte Twitch e Kick em segundos",
    description:
      "Entre com sua conta da Twitch, conecte a Kick via OAuth ou adicione streamers manualmente para ver quem está ao vivo em um só painel.",
    visual: "participants" as const,
  },
  {
    title: "Ache o clipe viral antes da concorrência",
    description:
      "Em vez de garimpar horas de VOD, filtre os clipes por views/hora, popularidade ou data e receba atualizações automáticas a cada 60 segundos.",
    visual: "hero" as const,
  },
  {
    title: "Corte em 9:16 e publique direto nas redes",
    description:
      "Ajuste webcam e gameplay no editor vertical integrado e publique direto via OAuth 2.0 no TikTok, Instagram Reels e YouTube Shorts.",
    visual: "timeline" as const,
  },
];

const channels = [
  {
    name: "Gaules",
    role: "Ao vivo na Twitch · 42,3k",
    platform: "twitch" as const,
    avatar: "https://assets.aceternity.com/avatars/1.webp",
  },
  {
    name: "xQc",
    role: "Ao vivo na Kick · 31,8k",
    platform: "kick" as const,
    avatar: "https://assets.aceternity.com/avatars/2.webp",
  },
];

function FollowTag({
  platform,
  className,
}: {
  platform: "twitch" | "kick";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-900/10 bg-white px-2.5 py-1.5 shadow-sm sm:px-3 sm:py-2 dark:border-white/10 dark:bg-neutral-800 dark:shadow-none",
        className,
      )}
    >
      {platform === "twitch" ? (
        <SiTwitch className="size-3.5 text-[#9146FF] sm:size-4" />
      ) : (
        <SiKick className="size-3.5 text-[#22c55e] sm:size-4 dark:text-[#53FC18]" />
      )}
      <span className="text-xs tracking-tight text-black dark:text-neutral-100">
        Ver clipes
      </span>
    </div>
  );
}

function ParticipantsVisual() {
  return (
    <div className="@container relative flex aspect-4/5 w-full items-center justify-center overflow-hidden rounded-2xl bg-linear-to-b from-violet-200 to-emerald-100 xl:aspect-auto xl:h-120">
      <div className="relative mx-4 w-full max-w-sm sm:mx-6">
        <div className="flex w-full flex-col gap-4 overflow-hidden rounded-xl border-4 border-white/20 bg-white p-3 shadow-md @sm:gap-6 @sm:p-4 dark:border-white/10 dark:bg-neutral-900">
          <div className="flex flex-col gap-2.5 @sm:gap-3">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Canais monitorados
            </p>
            <div className="h-px w-full bg-neutral-200 dark:bg-neutral-700" />
          </div>
          <div className="flex flex-col gap-3 @sm:gap-4">
            {channels.map((contact, index) => {
              const isLast = index === channels.length - 1;

              return (
                <div key={contact.name}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5 @sm:gap-3">
                      <img
                        src={contact.avatar}
                        alt={contact.name}
                        className="size-8 shrink-0 rounded-md object-cover @sm:size-10"
                      />
                      <div className="flex min-w-0 flex-col leading-tight">
                        <span className="truncate text-xs tracking-tight text-black @sm:text-sm dark:text-neutral-100">
                          {contact.name}
                        </span>
                        <span className="truncate text-xs tracking-tight text-black/60 dark:text-neutral-400">
                          {contact.role}
                        </span>
                      </div>
                    </div>
                    <div className="relative shrink-0">
                      <FollowTag
                        platform={contact.platform}
                        className="@max-xs:hidden"
                      />
                      <div className="hidden size-8 items-center justify-center rounded-lg border border-neutral-900/10 bg-white shadow-sm @max-xs:flex dark:border-white/10 dark:bg-neutral-800 dark:shadow-none">
                        {contact.platform === "twitch" ? (
                          <SiTwitch className="size-3.5 text-[#9146FF]" />
                        ) : (
                          <SiKick className="size-3.5 text-[#22c55e]" />
                        )}
                      </div>
                      {isLast ? (
                        <div className="absolute top-1/2 left-1/2 z-10">
                          <div className="relative">
                            <CursorIcon className="size-3.5 text-black dark:text-white" />
                            <div className="absolute top-3 left-2.5 flex h-5 items-center justify-center rounded-full border border-white bg-black px-2 text-xs font-medium tracking-tight text-white shadow-md dark:border-neutral-900 dark:bg-white dark:text-neutral-900">
                              Você
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {index === 0 ? (
                    <div className="mt-3 h-px w-full bg-neutral-200 @sm:mt-4 dark:bg-neutral-700" />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroVisual() {
  return (
    <div className="relative aspect-4/5 w-full overflow-hidden rounded-2xl bg-linear-to-t from-violet-200 to-blue-100 xl:aspect-auto xl:h-120">
      <img
        src="https://assets.aceternity.com/screenshots/colourful-office.webp"
        alt="Fluxo rápido de descoberta e edição de cortes virais"
        className="absolute inset-0 size-full object-cover"
      />
    </div>
  );
}

function TimeBadge({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 rounded bg-neutral-100 px-2 py-0.5 text-xs font-medium tracking-wide text-black/50 sm:px-2.5 dark:bg-neutral-800 dark:text-neutral-400">
      {children}
    </div>
  );
}

function TimelineCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative z-10 flex w-full items-center justify-between rounded-lg border-2 border-white/50 bg-white px-3 py-2.5 shadow-sm sm:px-4 sm:py-3.5 dark:border-white/10 dark:bg-neutral-900",
        className,
      )}
    >
      {children}
    </div>
  );
}

function TimelineVisual() {
  return (
    <div className="@container relative flex aspect-4/5 w-full items-center justify-center overflow-hidden rounded-2xl bg-linear-to-b from-emerald-200 to-violet-200 xl:aspect-auto xl:h-120">
      <div className="relative mx-3 flex w-full max-w-sm scale-95 flex-col items-center gap-4 xl:gap-7 @sm:mx-5 @sm:scale-100 @sm:gap-6">
        <div
          className="absolute top-0 bottom-3 left-1/2 z-0 w-0 -translate-x-1/2 border-l-2 border-dashed border-neutral-400/70 @sm:bottom-4 dark:border-neutral-500/70"
          aria-hidden
        />

        <TimelineCard>
          <div className="flex min-w-0 items-center gap-2 @sm:gap-2.5">
            <SiTwitch className="size-4 shrink-0 text-[#9146FF] @sm:size-4.5" />
            <span className="truncate text-xs font-medium text-neutral-900 @sm:text-sm dark:text-neutral-100">
              Clipe viral detectado
            </span>
          </div>
          <TimeBadge>14:21</TimeBadge>
        </TimelineCard>

        <TimelineCard>
          <div className="flex min-w-0 items-center gap-2 @sm:gap-2.5">
            <SiKick className="size-4 shrink-0 text-[#22c55e] @sm:size-4.5 dark:text-[#53FC18]" />
            <span className="truncate text-xs font-medium text-neutral-900 @sm:text-sm dark:text-neutral-100">
              Corte 9:16 com webcam IA
            </span>
          </div>
          <TimeBadge>14:22</TimeBadge>
        </TimelineCard>

        <TimelineCard className="items-start py-3 @sm:py-3.5">
          <div className="flex w-full flex-col gap-2.5 @sm:gap-3">
            <div className="flex flex-col gap-2.5 @sm:gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 @sm:gap-2.5">
                  <SiTiktok className="size-3.5 shrink-0 text-neutral-900 @sm:size-4 dark:text-white" />
                  <SiInstagram className="size-3.5 shrink-0 text-[#E4405F] @sm:size-4" />
                  <SiYoutube className="size-3.5 shrink-0 text-[#FF0000] @sm:size-4" />
                  <span className="truncate text-xs font-medium text-neutral-900 @sm:text-sm dark:text-neutral-100">
                    Pronto para publicar
                  </span>
                </div>
                <TimeBadge>14:23</TimeBadge>
              </div>
              <div className="h-px w-full bg-neutral-200 dark:bg-neutral-700" />
            </div>
            <div className="flex flex-col gap-1.5 @sm:gap-2">
              <div className="flex flex-wrap items-center gap-1.5 @sm:gap-2">
                <span className="text-xs font-medium tracking-wide text-neutral-900/60 dark:text-neutral-400">
                  Formato →
                </span>
                <span className="rounded border border-neutral-900/10 bg-neutral-50 px-2 py-1 text-xs font-medium tracking-wide text-neutral-900/80 shadow-sm @sm:px-3 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 dark:shadow-none">
                  Vertical 9:16 · MP4 H.264
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 @sm:gap-2">
                <span className="text-xs font-medium tracking-wide text-neutral-900/60 dark:text-neutral-400">
                  Destinos →
                </span>
                <span className="rounded border border-neutral-900/10 bg-neutral-50 px-2 py-1 text-xs font-medium tracking-wide text-neutral-900/80 shadow-sm @sm:px-3 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200 dark:shadow-none">
                  TikTok · Reels · Shorts
                </span>
              </div>
              <span className="text-xs font-medium tracking-wide text-neutral-900/60 dark:text-neutral-400">
                Status → Exportado em 2 min
              </span>
            </div>
          </div>
        </TimelineCard>

        <div className="relative z-10 flex size-7 items-center justify-center rounded-full bg-neutral-900 text-white shadow-md @sm:size-8 dark:bg-white dark:text-neutral-900">
          <PlusIcon className="size-3 @sm:size-3.5" />
        </div>
      </div>
    </div>
  );
}

function FeatureVisual({
  visual,
}: {
  visual: (typeof features)[number]["visual"];
}) {
  if (visual === "participants") return <ParticipantsVisual />;
  if (visual === "hero") return <HeroVisual />;
  return <TimelineVisual />;
}

export function HowItWorks() {
  return (
    <Section id="how-it-works" tone="tinted">
      <SectionHeader
        title={
          <>
            Pare de assistir 6 horas de live
            <br className="max-sm:hidden" /> para achar um único corte
          </>
        }
        description="Conecte Twitch e Kick gratuitamente, encontre os clipes que estão explodindo agora e publique cortes verticais no TikTok, Instagram Reels e YouTube Shorts."
      />

      <div className="mt-12 grid grid-cols-1 gap-10 md:mt-16 lg:grid-cols-3 lg:gap-5">
        {features.map((feature) => (
          <div
            key={feature.title}
            className="flex w-full flex-col gap-5 sm:grid sm:grid-cols-2 sm:items-center sm:gap-8 md:gap-12 lg:flex lg:items-stretch lg:gap-5"
          >
            <FeatureVisual visual={feature.visual} />
            <div className="flex flex-col gap-2">
              <h3 className={text.h3}>{feature.title}</h3>
              <p className={text.body}>{feature.description}</p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
