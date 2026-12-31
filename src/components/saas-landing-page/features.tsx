import {
  BarChart3,
  Hash,
  Layers,
  ScanFace,
  Scissors,
  ShieldCheck,
  Smartphone,
  Zap
} from 'lucide-react';
import { Section, SectionHeader, text } from '@/components/saas-landing-page/ui';

const BENTO_FEATURES = [
  {
    icon: <Smartphone className="h-4 w-4 text-emerald-300" />,
    tag: 'Cinema-Fit 100%',
    title: 'Enquadramento 9:16 livre sem deixar o clipe perto demais',
    description:
      'Escolha entre Split Streamer (35% Webcam + 65% Gameplay) ou Tela Cheia 9:16 e abra a área capturada até 100% da tela 16:9 com fundo blur suave e zero imagem esticada.',
    accent: 'hover:border-emerald-400/25'
  },
  {
    icon: <ScanFace className="h-4 w-4 text-violet-300" />,
    tag: 'Visão IA',
    title: 'Auto-Scanner neural de Webcam',
    description:
      'Detecta automaticamente o rosto do streamer no frame da live e posiciona o recorte da câmera no topo do formato vertical com um clique.',
    accent: 'hover:border-violet-400/25'
  },
  {
    icon: <Hash className="h-4 w-4 text-emerald-300" />,
    tag: 'Produtividade',
    title: 'Frases fixas na tela e #hashtags automáticas',
    description:
      'Salve seus ganchos e @arrobas favoritos para entrarem fixos em todo novo corte 9:16 e digite tags sem precisar apertar "#" toda vez na publicação.',
    accent: 'hover:border-emerald-400/25'
  },
  {
    icon: <BarChart3 className="h-4 w-4 text-emerald-300" />,
    tag: 'Display API v2',
    title: 'Analytics TikTok com snapshots diários reais',
    description:
      'Painel Bento dedicado com curvas de visualizações, curtidas, taxa de engajamento média, recordes da conta e evolução histórica salva diariamente no banco.',
    accent: 'hover:border-emerald-400/25'
  },
  {
    icon: <Layers className="h-4 w-4 text-violet-300" />,
    tag: 'Fila Turbo',
    title: 'Renderização FFmpeg no servidor em 2º plano',
    description:
      'Corte o trecho exato, ajuste o volume do clipe, adicione a logo do seu canal e dispare vários uploads seguidos sem travar seu navegador ou consumir sua placa de vídeo.',
    accent: 'hover:border-violet-400/25'
  },
  {
    icon: <Scissors className="h-4 w-4 text-emerald-300" />,
    tag: 'Cache Indexado',
    title: 'Aba "Meus Clipes" instantânea (Twitch + Kick)',
    description:
      'Veja todos os clipes que você mesmo criou nas lives com canal, data, duração e minuto exato da transmissão, mais o histórico dos cortes enviados ao TikTok.',
    accent: 'hover:border-emerald-400/25'
  }
];

export function Features() {
  return (
    <Section id="features">
      <SectionHeader
        title="Construído para velocidade real de canal de cortes"
        description="Cada ferramenta foi desenhada para eliminar etapas manuais entre o momento ao vivo na stream e o post vertical performando no TikTok."
      />

      <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 md:mt-14">
        {BENTO_FEATURES.map((feat) => (
          <article
            key={feat.title}
            className={`flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#0B1110]/90 p-6 transition ${feat.accent}`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#101816]">
                  {feat.icon}
                </span>
                <span className="rounded-full border border-white/[0.07] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[11px] text-[#94A39F]">
                  {feat.tag}
                </span>
              </div>

              <h3 className={`${text.h3} mt-4`}>{feat.title}</h3>
              <p className={`${text.body} mt-2`}>{feat.description}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/15 bg-emerald-500/[0.05] px-5 py-3.5 text-xs text-emerald-200/90">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            <strong>Segurança OAuth 2.0/2.1 de ponta a ponta:</strong> tokens criptografados com
            AES-256-GCM no servidor, cookies <code className="font-mono">HttpOnly</code> e Row-Level
            Security (RLS) no PostgreSQL.
          </span>
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300">
          <Zap className="h-3.5 w-3.5" />
          Zero instalação no PC
        </span>
      </div>
    </Section>
  );
}
