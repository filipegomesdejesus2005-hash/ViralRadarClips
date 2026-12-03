"use client";

import { cn } from "@/lib/utils";
import {
  Section,
  SectionHeader,
} from "@/components/saas-landing-page/ui";
import { FaQuoteLeft } from "react-icons/fa";

export type TestimonialWithHighlight = {
  logo: string;
  logoAlt: string;
  quote: string;
  title: string;
  designation: string;
  avatar: string;
  /** When true, the card receives emphasized “center spotlight” styling. */
  highlight?: boolean;
};

export const DEFAULT_TESTIMONIALS: TestimonialWithHighlight[] = [
  {
    logo: "https://assets.aceternity.com/logos/twitch.webp",
    logoAlt: "Twitch",
    quote:
      "Antes eu perdia horas caçando clipe em live do Gaules. Agora abro o radar, ordeno por views/hora e posto no TikTok antes de todo mundo.",
    title: "Lucas Ferreira",
    designation: "Canal de Cortes · 420k no TikTok",
    avatar: "https://i.pravatar.cc/150?img=12",
  },
  {
    logo: "https://cdn.simpleicons.org/kick/53FC18",
    logoAlt: "Kick",
    quote:
      "Baixar clipe da Kick em .m3u8 era um sofrimento. Aqui converte para MP4 em um clique e já abre no editor 9:16.",
    title: "Matheus Rocha",
    designation: "Clipador · Twitch & Kick",
    avatar: "https://i.pravatar.cc/150?img=33",
    highlight: true,
  },
  {
    logo: "https://assets.aceternity.com/logos/youtube.webp",
    logoAlt: "YouTube",
    quote:
      "Dobrei a frequência de YouTube Shorts sem precisar abrir editor pesado para cada corte de 40 segundos.",
    title: "Camila Duarte",
    designation: "Editora de Shorts · 180k inscritos",
    avatar: "https://i.pravatar.cc/150?img=45",
  },
  {
    logo: "https://cdn.simpleicons.org/tiktok/000000",
    logoAlt: "TikTok",
    quote:
      "A detecção automática de webcam economiza fácil metade do meu tempo. Só ajusto a caixa verde da gameplay e exporto.",
    title: "Rafael Mendes",
    designation: "Gestor de 4 contas de cortes no TikTok",
    avatar: "https://i.pravatar.cc/150?img=52",
    highlight: true,
  },
  {
    logo: "https://cdn.simpleicons.org/x/000000",
    logoAlt: "X (Twitter)",
    quote:
      "No Twitter/X quem posta o corte primeiro leva o alcance inteiro. O refresh de 60 segundos mudou o jogo da minha página.",
    title: "Bianca Lima",
    designation: "Página de Clipes no X · 95k seguidores",
    avatar: "https://i.pravatar.cc/150?img=16",
    highlight: true,
  },
  {
    logo: "https://assets.aceternity.com/logos/twitch.webp",
    logoAlt: "Twitch",
    quote:
      "Ver Twitch e Kick juntas no mesmo painel tirou 10 abas abertas do meu navegador durante as lives da noite.",
    title: "Diego Santana",
    designation: "Clipador Profissional",
    avatar: "https://i.pravatar.cc/150?img=68",
    highlight: true,
  },
  {
    logo: "https://cdn.simpleicons.org/kick/53FC18",
    logoAlt: "Kick",
    quote:
      "Adicionei 12 streamers da Kick manualmente e o feed já me mostra na hora quem abriu live e qual clipe está subindo.",
    title: "Thiago Alves",
    designation: "Dono de Rede de Cortes",
    avatar: "https://i.pravatar.cc/150?img=9",
  },
  {
    logo: "https://assets.aceternity.com/logos/youtube.webp",
    logoAlt: "YouTube",
    quote:
      "O filtro de views/hora pega exatamente o momento que começou a viralizar há 10 minutos, antes de saturar nos Shorts.",
    title: "Pedro Henrique",
    designation: "Criador de Cortes · YouTube & TikTok",
    avatar: "https://i.pravatar.cc/150?img=27",
    highlight: true,
  },
  {
    logo: "https://cdn.simpleicons.org/tiktok/000000",
    logoAlt: "TikTok",
    quote:
      "Três editores na minha equipe usam o mesmo fluxo: acha no radar, corta em 9:16 e sobe no TikTok, Shorts e X.",
    title: "Larissa Costa",
    designation: "Fundadora · Studio Clips BR",
    avatar: "https://i.pravatar.cc/150?img=44",
  },
];

type TestimonialsWithCenteredHighlightProps = {
  heading?: string;
  subheading?: string;
  testimonials?: TestimonialWithHighlight[];
};

export function Testimonials({
  heading = "Clipadores pararam de perder o timing dos cortes virais",
  subheading = "Relatos de canais de cortes e editores que monitoram Twitch e Kick com o Viral Radar.",
  testimonials = DEFAULT_TESTIMONIALS,
}: TestimonialsWithCenteredHighlightProps) {
  return (
    <Section id="customers">
      <SectionHeader align="center" title={heading} description={subheading} />

      <div className="mt-12 rounded-[24px] border border-neutral-200 p-2 md:mt-16 dark:border-neutral-700">
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {testimonials.map((item) => (
            <article
              key={`${item.title}-${item.avatar}`}
              className={cn(
                "relative flex h-full flex-col rounded-2xl border bg-neutral-100 p-6 transition dark:bg-neutral-900/80",
                item.highlight && "bg-white shadow-lg dark:bg-neutral-950",
              )}
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex h-9 max-w-[140px] items-center rounded-lg">
                  <img
                    src={item.logo}
                    alt={item.logoAlt}
                    width={96}
                    height={32}
                    className={cn(
                      "h-6 w-auto max-w-full object-contain object-left",
                      item.logoAlt !== "Kick" && "dark:invert dark:filter",
                    )}
                  />
                </div>
              </div>

              <blockquote className="flex flex-1 flex-col">
                <p className="relative text-base leading-relaxed tracking-tight text-balance text-neutral-800 md:text-lg dark:text-neutral-100">
                  <FaQuoteLeft
                    className="absolute -top-2 left-0 size-5 shrink-0 text-white drop-shadow-lg drop-shadow-black/10 dark:text-neutral-700 dark:drop-shadow-white/10"
                    aria-hidden
                  />
                  <span className="relative z-20">{item.quote}</span>
                </p>
              </blockquote>

              <div className="mt-6 flex items-center gap-3 pt-5 dark:border-white/6">
                <img
                  src={item.avatar}
                  alt=""
                  width={44}
                  height={44}
                  className="size-11 rounded-md bg-white object-cover p-1 shadow-sm ring-1 shadow-black/10 ring-black/10 dark:ring-neutral-800"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-900 dark:text-white">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {item.designation}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </Section>
  );
}
