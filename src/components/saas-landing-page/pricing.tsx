import { cn } from "@/lib/utils";
import { IconCheck } from "@tabler/icons-react";
import React from "react";
import {
  Button,
  Section,
  SectionHeader,
  text,
} from "@/components/saas-landing-page/ui";

type Plan = {
  id: string;
  name: string;
  description: string;
  price: number;
  features: string[];
  buttonText: string;
  href: string;
  featured?: boolean;
};

const plans: Plan[] = [
  {
    id: "starter",
    name: "Iniciante",
    description: "Para quem está começando o primeiro canal de cortes",
    price: 0,
    features: [
      "Busca em canais da Twitch e Kick",
      "Ordenação por views/hora, popularidade e data",
      "Download MP4 direto (incluindo Kick HLS)",
      "Editor Vertical 9:16 no navegador",
      "Atualização automática a cada 60s",
    ],
    buttonText: "Começar grátis com Twitch",
    href: "/auth/twitch",
  },
  {
    id: "pro",
    name: "Clipador Pro",
    description: "Para clipadores que postam todo dia no TikTok, Shorts e X",
    price: 29,
    features: [
      "Tudo do plano Iniciante",
      "Canais seguidos ilimitados (Twitch + Kick)",
      "Auto-detecção de webcam por IA no 9:16",
      "Presets de enquadramento para TikTok, YouTube e X",
      "Feed personalizado priorizando quem está ao vivo",
    ],
    buttonText: "Conectar conta agora",
    href: "/auth/kick",
    featured: true,
  },
  {
    id: "agency",
    name: "Rede de Cortes",
    description: "Para equipes e agências com vários canais de cortes",
    price: 79,
    features: [
      "Múltiplos editores no mesmo painel",
      "Monitoramento simultâneo de dezenas de lives",
      "Exportação prioritária sem fila",
      "Listas compartilhadas de streamers",
      "Suporte dedicado",
    ],
    buttonText: "Começar agora",
    href: "/auth/twitch",
  },
];

const enterpriseFeatures = [
  "Monitoramento 24/7 de Twitch e Kick",
  "Conversão HLS (.m3u8) para MP4 sem perda",
  "Editor vertical 9:16 com detecção facial",
  "Filtros de viralidade (views/hora)",
  "Pronto para TikTok, YouTube Shorts e X",
  "Sem programas pesados instalados",
];

export function Pricing() {
  return (
    <Section id="pricing" tone="tinted">
      <SectionHeader
        align="center"
        title="Planos pensados para a rotina de quem faz cortes"
        description="Comece grátis conectando sua conta da Twitch ou da Kick e escale conforme seus canais crescem."
      />

      <div className="mt-12 grid grid-cols-1 gap-4 md:mt-16 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <PlanCard plan={plan} key={plan.id} />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-10 rounded-2xl bg-white p-6 ring-1 ring-black/8 md:p-8 lg:grid-cols-3 lg:gap-16 dark:bg-neutral-900 dark:ring-white/10">
        <div className="flex flex-col items-start gap-3">
          <h3 className={text.h3}>Viral Radar para equipes de cortes</h3>
          <p className={text.body}>
            Gerencia vários canais de cortes no TikTok, YouTube Shorts e X?
            Centralize a busca de clipes da Twitch e da Kick para todo o time.
          </p>
          <Button href="#contact" variant="outline" className="mt-3">
            Falar com a equipe
          </Button>
        </div>
        <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-3">
          {enterpriseFeatures.map((feature) => (
            <Step key={feature}>{feature}</Step>
          ))}
        </ul>
      </div>
    </Section>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl p-6 ring-1 md:p-8",
        plan.featured
          ? "bg-white shadow-lg shadow-black/5 ring-black/10 dark:bg-neutral-900 dark:ring-white/15"
          : "bg-white/50 ring-black/6 dark:bg-neutral-900/40 dark:ring-white/8",
      )}
    >
      <h3 className={text.h3}>{plan.name}</h3>
      <p className={cn(text.body, "mt-1 md:min-h-12")}>{plan.description}</p>
      <p className="mt-6 flex items-baseline gap-1.5">
        <span className="text-4xl font-medium tracking-tight text-neutral-900 dark:text-white">
          R${plan.price}
        </span>
        <span className="text-sm text-neutral-500 dark:text-neutral-400">
          / mês
        </span>
      </p>
      <Button
        href={plan.href}
        variant={plan.featured ? "solid" : "outline"}
        className="mt-6 w-full"
      >
        {plan.buttonText}
      </Button>
      <ul className="mt-6 flex flex-col gap-3">
        {plan.features.map((feature) => (
          <Step key={feature}>{feature}</Step>
        ))}
      </ul>
    </div>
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
