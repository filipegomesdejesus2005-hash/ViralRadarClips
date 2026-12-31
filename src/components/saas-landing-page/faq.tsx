'use client';

import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Section, SectionHeader, text } from '@/components/saas-landing-page/ui';

type Question = {
  question: string;
  answer: string;
};

const DEFAULT_QUESTIONS: Question[] = [
  {
    question: 'O Viral Radar é 100% gratuito?',
    answer:
      'Sim! Durante o Beta Aberto, todos os recursos estão liberados gratuitamente — monitoramento Twitch e Kick, Meus Clipes, download em MP4, Estúdio Vertical 9:16, publicação direta no TikTok e Analytics TikTok. Os vídeos renderizados em 9:16 incluem apenas uma assinatura discreta e translúcida do Viral Radar que não atrapalha a visualização.'
  },
  {
    question: 'Como funciona a integração com Twitch, Kick e TikTok?',
    answer:
      'Você entra com sua conta da Twitch e/ou da Kick via OAuth oficial em segundos. Depois, na aba Integrações ou Analytics, conecta seu perfil do TikTok via Login Kit oficial para publicar cortes 9:16 diretamente e acompanhar visualizações, curtidas e taxa de engajamento em tempo real.'
  },
  {
    question: 'E a publicação em Instagram Reels e YouTube Shorts?',
    answer:
      'A postagem automática direta via API está ativa hoje para o TikTok. Os conectores diretos de Instagram Reels e YouTube Shorts estão marcados como "Em breve" enquanto passam pela homologação final das plataformas — mas você já pode baixar qualquer corte 9:16 pronto em MP4 H.264 com um clique para postar onde quiser.'
  },
  {
    question: 'Consigo abrir o enquadramento 9:16 sem deixar o vídeo com zoom exagerado?',
    answer:
      'Sim! O Estúdio Vertical 9:16 usa Cinema-Fit 1:1: você pode escolher entre preencher a tela vertical ou abrir a captura até 100% da tela horizontal 16:9 sem esticar nem achatar a imagem, com fundo desfocado suave estilo cinema.'
  },
  {
    question: 'Consigo baixar clipes da Kick em MP4 mesmo vindo em .m3u8?',
    answer:
      'Sim. O servidor do Viral Radar converte automaticamente o stream HLS (.m3u8) da Kick para MP4 limpo para download imediato ou edição direta no Estúdio 9:16.'
  },
  {
    question: 'Minhas credenciais e tokens ficam seguros?',
    answer:
      'Sim. Todos os tokens OAuth são criptografados com AES-256-GCM exclusivamente no servidor, protegidos por cookies HttpOnly e políticas de Row-Level Security (RLS) no PostgreSQL. Você pode desconectar qualquer conta com um clique.'
  }
];

export function FAQ({
  heading = 'Dúvidas frequentes',
  subheading = 'Tudo o que clipadores e donos de páginas de cortes perguntam antes de conectar suas contas.',
  questions = DEFAULT_QUESTIONS,
  className
}: {
  heading?: string;
  subheading?: string;
  questions?: Question[];
  className?: string;
}) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <Section id="faq" tone="tinted" className={className}>
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-18">
        <SectionHeader align="stack" title={heading} description={subheading} />
        <ul className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.07] bg-[#0B1110]/90 px-5 sm:px-6">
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
  onToggle
}: {
  item: Question;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const id = useId();

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={id}
        className="flex w-full items-center justify-between gap-4 py-4.5 text-left cursor-pointer"
      >
        <span className="text-sm font-semibold tracking-tight text-[#F4F7F6] sm:text-base">
          {item.question}
        </span>
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-[#111917] text-emerald-300 transition-transform duration-200',
            isOpen && 'rotate-45 border-emerald-400/30 bg-emerald-500/15'
          )}
        >
          <Plus className="h-3.5 w-3.5" />
        </span>
      </button>
      <div
        id={id}
        className={cn(
          'grid transition-all duration-200 ease-out',
          isOpen ? 'grid-rows-[1fr] opacity-100 pb-4.5' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="overflow-hidden">
          <p className={cn(text.body, 'max-w-prose')}>{item.answer}</p>
        </div>
      </div>
    </li>
  );
}
