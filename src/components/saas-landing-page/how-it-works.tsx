import { Flame, Radio, Scissors, Send } from 'lucide-react';
import { SiKick, SiTiktok, SiTwitch } from 'react-icons/si';
import { Section, SectionHeader, text } from '@/components/saas-landing-page/ui';

const STEPS = [
  {
    step: '01',
    icon: <Radio className="h-4 w-4 text-emerald-300" />,
    title: 'Conecte Twitch e Kick em segundos',
    description:
      'Entre com Twitch e/ou Kick via OAuth oficial. Seus canais seguidos, lives abertas, multistreams e seus próprios clipes aparecem sincronizados em um só lugar.',
    chips: ['Twitch Helix API', 'Kick OAuth 2.1 + PKCE', 'Multistream agrupado']
  },
  {
    step: '02',
    icon: <Flame className="h-4 w-4 text-violet-300" />,
    title: 'Garimpe pelo ritmo real de views/hora',
    description:
      'Em vez de assistir 6 horas de VOD, ordene por velocidade (views/hora), filtre por 24h, 7d ou 30d e converta clipes HLS (.m3u8) da Kick em MP4 automaticamente.',
    chips: ['Ranking views/hora', 'Meus Clipes instantâneo', 'HLS → MP4 no servidor']
  },
  {
    step: '03',
    icon: <Scissors className="h-4 w-4 text-emerald-300" />,
    title: 'Enquadre em 9:16 até 100% da tela e publique',
    description:
      'Use o auto-scanner de Webcam com IA, abra o enquadramento até 100% da tela 16:9 sem esticar (Cinema-Fit), aplique suas frases e #tags fixas e poste direto no TikTok.',
    chips: ['Cinema-Fit 1:1', 'Frases & #Tags fixas', 'Direct Post + Analytics TikTok']
  }
];

export function HowItWorks() {
  return (
    <Section id="how-it-works" tone="tinted">
      <SectionHeader
        title={
          <>
            Pare de assistir horas de live
            <br className="max-sm:hidden" /> para achar um único corte
          </>
        }
        description="Do pico de audiência na live ao vídeo vertical publicado e monitorado no TikTok em menos de 2 minutos — direto pelo navegador."
      />

      <div className="mt-12 grid grid-cols-1 gap-5 md:mt-14 lg:grid-cols-3">
        {STEPS.map((item) => (
          <article
            key={item.step}
            className="group flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0C1211]/90 p-6 transition hover:border-emerald-400/25"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#111917]">
                  {item.icon}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#647470]">
                  PASSO {item.step}
                </span>
              </div>

              <h3 className={`${text.h3} mt-5`}>{item.title}</h3>
              <p className={`${text.body} mt-2`}>{item.description}</p>
            </div>

            <div className="mt-6 flex flex-wrap gap-1.5 border-t border-white/[0.05] pt-4">
              {item.chips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-lg border border-white/[0.06] bg-[#080D0C] px-2.5 py-1 font-mono text-[11px] text-[#94A39F]"
                >
                  {chip}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#0C1211]/70 px-5 py-3.5 text-xs text-[#94A39F]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <Send className="h-3.5 w-3.5 text-emerald-400" />
            Fluxo ponta a ponta:
          </span>
          <span className="inline-flex items-center gap-1.5">
            <SiTwitch className="h-3.5 w-3.5 text-[#9146FF]" />
            Twitch
          </span>
          <span>+</span>
          <span className="inline-flex items-center gap-1.5">
            <SiKick className="h-3.5 w-3.5 text-[#53FC18]" />
            Kick
          </span>
          <span>→</span>
          <span className="text-violet-300 font-medium">Estúdio 9:16 Server-Side</span>
          <span>→</span>
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
            <SiTiktok className="h-3.5 w-3.5" />
            TikTok + Analytics
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#647470]">
          Instagram Reels &amp; YouTube Shorts: integração pronta (em breve)
        </span>
      </div>
    </Section>
  );
}
