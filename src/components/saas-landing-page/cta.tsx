"use client";

import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from "react-icons/si";
import {
  Button,
  Section,
  surfaces,
  text,
} from "@/components/saas-landing-page/ui";
import { cn } from "@/lib/utils";

export function CTA() {
  return (
    <Section id="contact" className="pt-0 md:pt-0">
      <div
        className={cn(
          "grid grid-cols-1 overflow-hidden rounded-3xl ring-1 ring-black/8 md:grid-cols-3 dark:ring-white/10",
          surfaces.tinted,
        )}
      >
        <div className="flex flex-col items-start gap-5 p-8 md:col-span-2 md:p-12">
          <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Beta Aberto · 100% Gratuito
          </span>
          <h2 className="text-3xl font-medium tracking-tight text-balance text-neutral-900 sm:text-4xl dark:text-white">
            Seu próximo corte viral já está acontecendo ao vivo
          </h2>
          <p className={cn(text.lead, "max-w-lg")}>
            Conecte sua conta da Twitch ou da Kick gratuitamente e publique
            cortes 9:16 direto no TikTok, Instagram Reels e YouTube Shorts.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <Button href="/auth/twitch">
              <SiTwitch className="mr-2 size-4 text-[#a78bfa]" />
              Entrar grátis com Twitch
            </Button>
            <Button href="/auth/kick" variant="outline">
              <SiKick className="mr-2 size-4 text-[#22c55e] dark:text-[#53FC18]" />
              Entrar grátis com Kick
            </Button>
          </div>
        </div>

        <div className="flex flex-col justify-center gap-4 border-t border-black/8 p-8 md:border-t-0 md:border-l md:p-12 dark:border-white/10">
          <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Publicação Direta Integrada
          </p>
          <p className="text-base text-pretty text-neutral-800 dark:text-neutral-200">
            Envie vários vídeos seguidos com a Fila Turbo em 2º plano — cada
            plataforma recebe o MP4 vertical 9:16 otimizado automaticamente.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-neutral-700 dark:text-neutral-300">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/5 px-2.5 py-1.5 dark:bg-white/10">
              <SiTiktok className="size-3.5" />
              TikTok
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/5 px-2.5 py-1.5 dark:bg-white/10">
              <SiInstagram className="size-3.5 text-[#E4405F]" />
              Reels
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/5 px-2.5 py-1.5 dark:bg-white/10">
              <SiYoutube className="size-3.5 text-[#FF0000]" />
              Shorts
            </span>
          </div>
        </div>
      </div>
    </Section>
  );
}
