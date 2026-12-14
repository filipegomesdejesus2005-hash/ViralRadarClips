"use client";

import React from "react";
import { cn } from "@/lib/utils";
import {
  Section,
  SectionHeader,
} from "@/components/saas-landing-page/ui";
import {
  SiInstagram,
  SiKick,
  SiTiktok,
  SiTwitch,
  SiYoutube,
} from "react-icons/si";

type UseCaseCard = {
  id: string;
  badge: string;
  icon: React.ReactNode;
  title: string;
  workflow: string;
  description: string;
  highlight?: boolean;
};

const CREATOR_WORKFLOWS: UseCaseCard[] = [
  {
    id: "twitch-velocity",
    badge: "Twitch · Views/hora",
    icon: <SiTwitch className="size-5 text-[#9146FF]" />,
    title: "Canais de Cortes de Lives Grandes",
    workflow: "Ordenação por velocidade + Refresh 60s",
    description:
      "Encontre o clipe que acabou de explodir nos últimos 10 minutos antes de saturar no feed, sem precisar assistir horas de VOD.",
    highlight: true,
  },
  {
    id: "kick-hls-mp4",
    badge: "Kick · HLS para MP4",
    icon: <SiKick className="size-5 text-[#22c55e] dark:text-[#53FC18]" />,
    title: "Clipadores de Streamers da Kick",
    workflow: "Conversão automática .m3u8 → MP4",
    description:
      "Baixe clipes da Kick já convertidos em MP4 limpo com um clique ou abra direto no Estúdio Vertical 9:16 sem programas externos.",
    highlight: true,
  },
  {
    id: "tiktok-direct",
    badge: "TikTok · Direct Post API",
    icon: <SiTiktok className="size-5 text-neutral-900 dark:text-white" />,
    title: "Páginas Virais no TikTok",
    workflow: "Webcam + Gameplay 9:16 com IA",
    description:
      "Enquadre o rosto do streamer automaticamente com IA, ajuste a gameplay e envie direto para o TikTok via OAuth 2.0 oficial.",
  },
  {
    id: "instagram-reels",
    badge: "Instagram · Reels API",
    icon: <SiInstagram className="size-5 text-[#E4405F]" />,
    title: "Perfis de Cortes no Instagram Reels",
    workflow: "Unified Login + Upload Resumable",
    description:
      "Conecte sua conta profissional do Instagram e publique Reels verticais 9:16 com legenda, hashtags e compartilhamento no Feed.",
    highlight: true,
  },
  {
    id: "youtube-shorts",
    badge: "YouTube · Shorts 9:16",
    icon: <SiYoutube className="size-5 text-[#FF0000]" />,
    title: "Canais de YouTube Shorts",
    workflow: "Proporção 9:16 nativa + #Shorts",
    description:
      "Renderização no servidor em 720x1280 H.264/AAC garantindo que todo clipe suba classificado nativamente na estante de Shorts.",
  },
  {
    id: "turbo-queue",
    badge: "Modo Turbo · 2º Plano",
    icon: <SiTwitch className="size-5 text-[#9146FF]" />,
    title: "Operações de Alta Frequência",
    workflow: "Fila Turbo sem travar a tela",
    description:
      "Dispare o upload de um clipe, minimize em 2º plano na mesma hora e já comece a cortar o próximo lance enquanto os envios finalizam.",
    highlight: true,
  },
];

export function Testimonials({
  heading = "Desenhado para quem disputa cada minuto do timing viral",
  subheading = "Fluxos reais pensados para clipadores solo, páginas de cortes e editores multi-plataforma no Beta Aberto gratuito.",
}: {
  heading?: string;
  subheading?: string;
}) {
  return (
    <Section id="customers">
      <SectionHeader align="center" title={heading} description={subheading} />

      <div className="mt-12 rounded-[24px] border border-neutral-200 p-2 md:mt-16 dark:border-neutral-700">
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {CREATOR_WORKFLOWS.map((item) => (
            <article
              key={item.id}
              className={cn(
                "relative flex h-full flex-col justify-between rounded-2xl border border-black/6 bg-neutral-100 p-6 transition dark:border-white/8 dark:bg-neutral-900/80",
                item.highlight && "bg-white shadow-lg dark:bg-neutral-950",
              )}
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-neutral-200/70 dark:bg-neutral-800">
                    {item.icon}
                  </span>
                  <span className="rounded-full bg-black/5 px-2.5 py-1 font-mono text-[11px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                    {item.badge}
                  </span>
                </div>

                <h3 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  {item.description}
                </p>
              </div>

              <div className="mt-6 border-t border-black/6 pt-3 text-xs font-medium text-[#9146FF] dark:border-white/8 dark:text-[#c4b5fd]">
                {item.workflow}
              </div>
            </article>
          ))}
        </div>
      </div>
    </Section>
  );
}
