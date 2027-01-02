'use client';

import { Check } from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { Button, Section, SectionHeader, text } from '@/components/saas-landing-page/ui';
import { useOAuthLogin } from '@/components/landing/OAuthLoginModal';

const BETA_FEATURES = [
  'Monitoramento simultâneo de canais seguidos e multistreams na Twitch e Kick',
  'Ranking em tempo real por views/hora, visualizações totais, recentes e A–Z',
  'Conversão automática de clipes HLS (.m3u8) da Kick para MP4 limpo',
  'Estúdio Vertical 9:16 com auto-scanner de Webcam IA e Cinema-Fit até 100% da tela',
  'Frases e @arrobas fixas na tela + #hashtags automáticas sem redigitar "#"',
  'Publicação direta no TikTok via Content Posting API v2 + Fila Turbo em 2º plano',
  'Painel Analytics TikTok (Display API v2) com views, engajamento e snapshots diários',
  'Download livre do MP4 9:16 renderizado no servidor para postar em qualquer rede'
];

const SECURITY_AND_STATUS = [
  { label: 'OAuth oficial Twitch & Kick (PKCE)', status: 'active' as const },
  { label: 'TikTok Direct Post + Analytics v2', status: 'active' as const },
  { label: 'Criptografia AES-256-GCM + RLS', status: 'active' as const },
  { label: 'Limpeza automática de cache (5 min)', status: 'active' as const },
  { label: 'Publicação direta Instagram Reels', status: 'soon' as const },
  { label: 'Publicação direta YouTube Shorts', status: 'soon' as const }
];

export function Pricing() {
  const { startOAuthLogin, getAuthHref } = useOAuthLogin();

  return (
    <Section id="pricing">
      <SectionHeader
        align="center"
        title="100% Gratuito durante o Beta Aberto"
        description="Acesso completo ao radar Twitch + Kick, Estúdio Vertical 9:16, publicação direta no TikTok e Analytics sem cartão de crédito."
      />

      <div className="mx-auto mt-12 max-w-4xl">
        <div className="rounded-3xl border border-emerald-400/20 bg-[#0B1110]/95 p-6 shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)] sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] pb-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-300">
                Acesso Liberado · Sem cartão de crédito
              </span>
              <h3 className={`${text.h3} mt-3 text-2xl`}>Plano Beta Aberto — Completo</h3>
              <p className={`${text.body} mt-1`}>
                Todas as ferramentas de monitoramento, corte vertical 9:16, publicação no TikTok e
                métricas liberadas gratuitamente.
              </p>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-white">
                R$ 0
              </span>
              <span className="text-sm text-[#94A39F]">/ mês no Beta</span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {BETA_FEATURES.map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-sm text-[#F4F7F6]">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                  <Check className="h-3 w-3" />
                </span>
                <span className="leading-snug text-[#D4DDD9]">{item}</span>
              </div>
            ))}
          </div>

          <div className="mt-7 grid grid-cols-1 gap-2 border-t border-white/[0.06] pt-6 sm:grid-cols-3">
            {SECURITY_AND_STATUS.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-[#080D0C] px-3 py-2 text-xs"
              >
                <span className="truncate text-[#94A39F]">{item.label}</span>
                {item.status === 'active' ? (
                  <span className="shrink-0 rounded border border-emerald-400/25 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    Ativo
                  </span>
                ) : (
                  <span className="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#94A39F]">
                    Em breve
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button
              href={getAuthHref('twitch')}
              onClick={(e) => startOAuthLogin('twitch', e)}
              variant="solid"
            >
              <SiTwitch className="h-4 w-4 text-violet-200" />
              Começar grátis com Twitch
            </Button>
            <Button
              href={getAuthHref('kick')}
              onClick={(e) => startOAuthLogin('kick', e)}
              variant="outline"
            >
              <SiKick className="h-4 w-4 text-[#53FC18]" />
              Começar grátis com Kick
            </Button>
            <div className="ml-auto flex items-center gap-3 text-xs text-[#94A39F]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <SiTiktok className="h-3.5 w-3.5" />
                TikTok Ativo
              </span>
              <span className="inline-flex items-center gap-1.5 opacity-65" title="Em breve">
                <SiInstagram className="h-3.5 w-3.5 text-[#E4405F]" />
                <SiYoutube className="h-4 w-4 text-[#FF0000]" />
                Em breve
              </span>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
