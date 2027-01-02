'use client';

import { BarChart3 } from 'lucide-react';
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from 'react-icons/si';
import { Button, Section, text } from '@/components/saas-landing-page/ui';
import { useOAuthLogin } from '@/components/landing/OAuthLoginModal';

export function CTA() {
  const { startOAuthLogin, getAuthHref } = useOAuthLogin();

  return (
    <Section id="contact">
      <div className="grid grid-cols-1 overflow-hidden rounded-3xl border border-violet-400/20 bg-gradient-to-br from-[#0F151D]/95 via-[#0B1110]/95 to-[#0A1512]/95 md:grid-cols-3">
        <div className="flex flex-col items-start gap-4 p-7 md:col-span-2 md:p-11">
          <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-300">
            Beta Aberto · 100% Gratuito
          </span>
          <h2 className="text-3xl font-semibold tracking-tight text-balance text-white sm:text-4xl">
            Seu próximo corte viral já está acontecendo ao vivo
          </h2>
          <p className={`${text.lead} max-w-xl`}>
            Conecte sua conta da Twitch ou da Kick gratuitamente, edite em 9:16 com Cinema-Fit sem
            distorção e publique direto no TikTok acompanhando cada view no Analytics.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <Button
              href={getAuthHref('twitch')}
              onClick={(e) => startOAuthLogin('twitch', e)}
              variant="solid"
            >
              <SiTwitch className="h-4 w-4 text-violet-200" />
              Entrar grátis com Twitch
            </Button>
            <Button
              href={getAuthHref('kick')}
              onClick={(e) => startOAuthLogin('kick', e)}
              variant="outline"
            >
              <SiKick className="h-4 w-4 text-[#53FC18]" />
              Entrar grátis com Kick
            </Button>
          </div>
        </div>

        <div className="flex flex-col justify-center gap-3.5 border-t border-white/[0.06] p-7 md:border-t-0 md:border-l md:p-10">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Ecossistema Conectado
          </p>
          <p className="text-sm leading-relaxed text-[#D4DDD9]">
            Envie múltiplos cortes seguidos com a Fila Turbo em 2º plano e acompanhe o crescimento
            diário da sua conta no painel de Analytics.
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/12 px-2.5 py-1.5 text-emerald-200">
              <SiTiktok className="h-3.5 w-3.5" />
              TikTok Direct
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 bg-violet-500/12 px-2.5 py-1.5 text-violet-200">
              <BarChart3 className="h-3.5 w-3.5" />
              Analytics v2
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 text-[#94A39F]">
              <SiInstagram className="h-3 w-3 text-[#E4405F]" />
              <SiYoutube className="h-3.5 w-3.5 text-[#FF0000]" />
              Em breve
            </span>
          </div>
        </div>
      </div>
    </Section>
  );
}
