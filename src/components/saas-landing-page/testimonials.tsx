import React from 'react';
import { BarChart3, Clock, Layers } from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { cn } from '@/lib/utils';
import { Section, SectionHeader } from '@/components/saas-landing-page/ui';

type UseCaseCard = {
  id: string;
  badge: string;
  icon: React.ReactNode;
  title: string;
  workflow: string;
  description: string;
  comingSoon?: boolean;
};

const CREATOR_WORKFLOWS: UseCaseCard[] = [
  {
    id: 'twitch-velocity',
    badge: 'Twitch · Views/hora',
    icon: <SiTwitch className="h-4 w-4 text-[#9146FF]" />,
    title: 'Canais de Cortes de Lives Grandes',
    workflow: 'Ordenação por velocidade + Auto-Sync 30s',
    description:
      'Detecte o clipe que acabou de explodir nos últimos minutos antes de saturar no feed, sem precisar assistir horas de VOD.'
  },
  {
    id: 'kick-hls-mp4',
    badge: 'Kick · HLS → MP4',
    icon: <SiKick className="h-4 w-4 text-[#53FC18]" />,
    title: 'Clipadores de Streamers da Kick',
    workflow: 'Conversão automática .m3u8 → MP4',
    description:
      'Baixe clipes da Kick já convertidos em MP4 limpo com um clique ou edite direto no Estúdio Vertical 9:16 sem programas externos.'
  },
  {
    id: 'tiktok-direct',
    badge: 'TikTok · Direct Post',
    icon: <SiTiktok className="h-4 w-4 text-white" />,
    title: 'Páginas Virais no TikTok',
    workflow: 'Cinema-Fit 9:16 + Frases/#Tags Fixas',
    description:
      'Enquadre webcam + gameplay até 100% da largura sem esticar, aplique seus textos fixos e publique direto no TikTok via Content Posting API v2.'
  },
  {
    id: 'tiktok-analytics',
    badge: 'TikTok · Display API v2',
    icon: <BarChart3 className="h-4 w-4 text-emerald-300" />,
    title: 'Análise de Retenção e Engajamento',
    workflow: 'Views, Likes, Taxa % e Recordes',
    description:
      'Acompanhe quais cortes bateram recorde de views e engajamento no TikTok com gráficos em tempo real e snapshots diários automáticos.'
  },
  {
    id: 'turbo-queue',
    badge: 'Modo Turbo · 2º Plano',
    icon: <Layers className="h-4 w-4 text-violet-300" />,
    title: 'Operações de Alta Frequência',
    workflow: 'Fila assíncrona sem travar a tela',
    description:
      'Dispare o upload de um corte, minimize a fila na mesma hora e já comece a editar o próximo lance enquanto o servidor finaliza a postagem.'
  },
  {
    id: 'reels-shorts-soon',
    badge: 'Em breve',
    icon: (
      <span className="flex items-center gap-1">
        <SiInstagram className="h-3.5 w-3.5 text-[#E4405F]" />
        <SiYoutube className="h-3.5 w-3.5 text-[#FF0000]" />
      </span>
    ),
    title: 'Expansão Multi-Rede (Reels & Shorts)',
    workflow: 'Download MP4 9:16 já disponível hoje',
    description:
      'Enquanto a publicação direta em Instagram Reels e YouTube Shorts está em liberação final, você já pode baixar o MP4 9:16 pronto com 1 clique.',
    comingSoon: true
  }
];

export function Testimonials() {
  return (
    <Section id="customers" tone="tinted">
      <SectionHeader
        align="center"
        title="Desenhado para quem disputa cada minuto do timing viral"
        description="Fluxos reais para clipadores solo, páginas de cortes e operações multi-canal no Beta Aberto gratuito."
      />

      <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 md:mt-14">
        {CREATOR_WORKFLOWS.map((item) => (
          <article
            key={item.id}
            className={cn(
              'flex h-full flex-col justify-between rounded-2xl border p-6 transition',
              item.comingSoon
                ? 'border-white/[0.05] bg-[#0A0F0E]/75'
                : 'border-white/[0.06] bg-[#0C1211]/90 hover:border-violet-400/25'
            )}
          >
            <div>
              <div className="mb-4 flex items-center justify-between gap-3">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.07] bg-[#111917]">
                  {item.icon}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px]',
                    item.comingSoon
                      ? 'border-amber-400/25 bg-amber-500/10 text-amber-300'
                      : 'border-white/[0.07] bg-white/[0.04] text-[#94A39F]'
                  )}
                >
                  {item.comingSoon && <Clock className="h-3 w-3" />}
                  {item.badge}
                </span>
              </div>

              <h3 className="text-base font-semibold tracking-tight text-white">{item.title}</h3>
              <p className="mt-1 font-mono text-xs text-emerald-300/90">{item.workflow}</p>
              <p className="mt-2.5 text-sm leading-relaxed text-[#94A39F]">{item.description}</p>
            </div>
          </article>
        ))}
      </div>
    </Section>
  );
}
