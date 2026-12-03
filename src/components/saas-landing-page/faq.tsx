"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IconPlus } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import {
  Section,
  SectionHeader,
  text,
} from "@/components/saas-landing-page/ui";

type Question = {
  question: string;
  answer: string;
};

const DEFAULT_QUESTIONS: Question[] = [
  {
    question: "Como funciona a integração com Twitch e Kick?",
    answer:
      "Você conecta sua conta da Twitch e/ou da Kick via OAuth oficial em segundos. Na Twitch, seus canais seguidos aparecem automaticamente; na Kick, você também pode adicionar e acompanhar qualquer streamer pelo nome diretamente no painel.",
  },
  {
    question: "Consigo baixar clipes da Kick em MP4 mesmo vindo em .m3u8?",
    answer:
      "Sim. O servidor do Viral Radar converte o stream HLS (.m3u8) da Kick para MP4 automaticamente sem recodificação pesada, para você baixar pronto ou abrir direto no Editor Vertical 9:16.",
  },
  {
    question: "O editor vertical 9:16 serve para TikTok, YouTube Shorts e X?",
    answer:
      "Sim. Você enquadra a webcam (com detecção automática de rosto por IA ou presets rápidos de canto) e a gameplay no formato vertical 9:16 direto no navegador e exporta pronto para TikTok, YouTube Shorts, Reels e X (Twitter).",
  },
  {
    question: "Como o radar descobre os clipes que estão viralizando?",
    answer:
      "Em vez de olhar apenas visualizações totais, calculamos a velocidade de crescimento em views/hora e atualizamos o feed automaticamente a cada 60 segundos — assim você encontra o clipe enquanto ele ainda está subindo.",
  },
  {
    question: "Preciso instalar algum programa pesado no computador?",
    answer:
      "Não. Todo o monitoramento de lives, busca de clipes, download MP4 e corte vertical 9:16 roda direto no navegador.",
  },
  {
    question: "Minhas credenciais e tokens ficam seguros?",
    answer:
      "Sim. A autenticação da Kick usa OAuth 2.1 com PKCE e os tokens ficam armazenados exclusivamente no servidor em sessão protegida por cookie HttpOnly.",
  },
];

export function FAQ({
  heading = "Dúvidas frequentes",
  subheading = "O que clipadores e editores costumam perguntar antes de começar a usar o Viral Radar.",
  questions = DEFAULT_QUESTIONS,
  className,
}: {
  heading?: string;
  subheading?: string;
  questions?: Question[];
  className?: string;
}) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <Section id="faq" className={className}>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
        <SectionHeader align="stack" title={heading} description={subheading} />
        <ul className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {questions.map((item, index) => (
            <FAQItem
              key={item.question}
              item={item}
              isOpen={open === index}
              onToggle={() => setOpen(open === index ? null : index)}
            />
          ))}
        </ul>
      </div>
    </Section>
  );
}

function FAQItem({
  item,
  isOpen,
  onToggle,
}: {
  item: Question;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const reduceMotion = useReducedMotion();

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={id}
        className="flex w-full items-center justify-between gap-6 py-5 text-left"
      >
        <span className="text-base font-medium tracking-tight text-neutral-900 dark:text-white">
          {item.question}
        </span>
        <motion.span
          animate={{ rotate: isOpen ? 45 : 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.2,
            ease: [0.23, 1, 0.32, 1],
          }}
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
        >
          <IconPlus className="size-3.5" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              duration: reduceMotion ? 0 : 0.25,
              ease: [0.23, 1, 0.32, 1],
            }}
            className="overflow-hidden"
          >
            <p className={cn(text.body, "max-w-prose pb-5")}>{item.answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
