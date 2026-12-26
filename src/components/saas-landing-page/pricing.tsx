import { cn } from "@/lib/utils";
import { IconCheck } from "@tabler/icons-react";
import React from "react";
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from "react-icons/si";
import {
  Button,
  Section,
  SectionHeader,
  text,
} from "@/components/saas-landing-page/ui";

const betaCoreFeatures = [
  "Monitoramento simultâneo de canais seguidos na Twitch e na Kick",
  "Ranking em tempo real por views/hora, visualizações totais e data",
  "Conversão automática de clipes HLS (.m3u8) da Kick para MP4 limpo",
  "Estúdio Vertical 9:16 com detecção automática de webcam por IA",
  "Renderização rápida em MP4 H.264/AAC no servidor (sem travar o PC)",
  "Publicação direta via OAuth 2.0 no TikTok, Instagram Reels e YouTube Shorts",
  "Fila Turbo em 2º plano para enviar vários cortes seguidos sem esperar",
  "Atualização automática do radar a cada 60 segundos",
];

const platformHighlights = [
  "OAuth oficial Twitch & Kick (PKCE)",
  "TikTok Content Posting API v2",
  "Instagram Reels via Meta Graph API",
  "YouTube Shorts 9:16 nativo",
  "Tokens criptografados (AES-256-GCM)",
  "Limpeza automática de cache a cada 5 min",
];

export function Pricing() {
  return (
    <Section id="pricing" tone="tinted">
      <SectionHeader
        align="center"
        title="100% Gratuito durante o Beta Aberto"
        description="Todos os recursos de monitoramento, edição vertical 9:16 e publicação direta estão liberados gratuitamente para clipadores e canais de cortes."
      />

      <div className="mx-auto mt-12 max-w-4xl md:mt-16">
        <div className="flex flex-col rounded-3xl bg-white p-6 shadow-lg shadow-black/5 ring-1 ring-black/10 md:p-10 dark:bg-neutral-900 dark:ring-white/15">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Acesso Liberado · Sem cartão de crédito
              </span>
              <h3 className={cn(text.h3, "mt-3 text-2xl")}>
                Acesso Completo — Beta Aberto
              </h3>
              <p className={cn(text.body, "mt-1")}>
                Use todas as ferramentas de monitoramento, edição 9:16 e publicação direta sem assinatura mensal.
              </p>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="text-5xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                R$ 0
              </span>
              <span className="text-sm text-neutral-500 dark:text-neutral-400">
                / mês no Beta
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button href="/auth/twitch" variant="solid">
              <SiTwitch className="mr-2 size-4 text-[#c4b5fd]" />
              Começar grátis com Twitch
            </Button>
            <Button href="/auth/kick" variant="outline">
              <SiKick className="mr-2 size-4 text-[#22c55e] dark:text-[#53FC18]" />
              Começar grátis com Kick
            </Button>
            <div className="ml-auto flex items-center gap-2.5 text-neutral-500 dark:text-neutral-400">
              <SiTiktok className="size-4" title="TikTok" />
              <SiInstagram className="size-4 text-[#E4405F]" title="Instagram Reels" />
              <SiYoutube className="size-4.5 text-[#FF0000]" title="YouTube Shorts" />
            </div>
          </div>

          <div className="my-8 h-px w-full bg-neutral-200 dark:bg-neutral-800" />

          <ul className="grid grid-cols-1 gap-x-8 gap-y-3.5 sm:grid-cols-2">
            {betaCoreFeatures.map((feature) => (
              <Step key={feature}>{feature}</Step>
            ))}
          </ul>
        </div>
      </div>

      <div className="mx-auto mt-4 grid max-w-4xl grid-cols-1 gap-8 rounded-2xl bg-white p-6 ring-1 ring-black/8 md:p-8 lg:grid-cols-3 lg:gap-12 dark:bg-neutral-900 dark:ring-white/10">
        <div className="flex flex-col items-start gap-2.5">
          <h3 className={text.h3}>Dúvidas ou feedback do Beta?</h3>
          <p className={text.body}>
            Opera uma rede de cortes ou quer sugerir melhorias diretas no fluxo de upload? Fale direto com o desenvolvedor.
          </p>
          <Button
            href="mailto:filipegomesdejesus2005@gmail.com?subject=Feedback%20Viral%20Radar%20Beta"
            variant="outline"
            className="mt-2"
          >
            Enviar feedback por e-mail
          </Button>
        </div>
        <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:col-span-2">
          {platformHighlights.map((feature) => (
            <Step key={feature}>{feature}</Step>
          ))}
        </ul>
      </div>
    </Section>
  );
}

function Step({ children }: { children: React.ReactNode }) {
  return (
    <li className={cn(text.body, "flex items-start gap-2.5")}>
      <span className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-[#9146FF]/12 text-[#9146FF]">
        <IconCheck className="size-3 stroke-3" />
      </span>
      {children}
    </li>
  );
}
