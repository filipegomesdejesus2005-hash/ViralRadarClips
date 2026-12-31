import { Zap } from 'lucide-react';
import { SiKick, SiTiktok, SiTwitch } from 'react-icons/si';

const FOOTER_LINKS = {
  Produto: [
    { label: 'Como funciona', href: '#how-it-works' },
    { label: 'Estúdio 9:16 Cinema-Fit', href: '#features' },
    { label: 'Analytics TikTok', href: '#features' },
    { label: 'Beta Gratuito', href: '#pricing' },
    { label: 'FAQ', href: '#faq' }
  ],
  Plataformas: [
    { label: 'Entrar com Twitch', href: '/auth/twitch' },
    { label: 'Entrar com Kick', href: '/auth/kick' },
    { label: 'TikTok Direct Post (Ativo)', href: '#features' },
    { label: 'Instagram Reels (Em breve)', href: '#pricing' },
    { label: 'YouTube Shorts (Em breve)', href: '#pricing' }
  ],
  Legal: [
    { label: 'Termos de Uso', href: '/terms' },
    { label: 'Política de Privacidade', href: '/privacy' },
    { label: 'Exclusão de Dados', href: '/privacy#exclusao-de-dados' },
    { label: 'Contato', href: 'mailto:filipegomesdejesus2005@gmail.com' }
  ]
};

export function Footer() {
  return (
    <footer className="border-t border-white/[0.06] bg-[#060908] px-4 pt-14 pb-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          <div className="col-span-2">
            <a href="#top" className="flex w-fit items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-400/30 bg-gradient-to-br from-violet-500/25 to-emerald-500/15 text-emerald-300">
                <Zap className="h-4 w-4 fill-emerald-300/20" />
              </span>
              <span className="text-base font-semibold tracking-tight text-white">Viral Radar</span>
            </a>
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#94A39F]">
              Monitoramento em tempo real da Twitch e da Kick, Estúdio Vertical 9:16 com Cinema-Fit,
              publicação direta e Analytics do TikTok para clipadores.
            </p>
            <div className="mt-5 flex items-center gap-3 text-[#94A39F]">
              <a
                href="/auth/twitch"
                aria-label="Twitch"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.07] bg-[#0C1211] text-[#9146FF] transition hover:border-purple-400/40"
              >
                <SiTwitch className="h-4 w-4" />
              </a>
              <a
                href="/auth/kick"
                aria-label="Kick"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.07] bg-[#0C1211] text-[#53FC18] transition hover:border-emerald-400/40"
              >
                <SiKick className="h-4 w-4" />
              </a>
              <a
                href="#features"
                aria-label="TikTok"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.07] bg-[#0C1211] text-white transition hover:border-emerald-400/40"
              >
                <SiTiktok className="h-4 w-4" />
              </a>
            </div>
          </div>

          {Object.entries(FOOTER_LINKS).map(([category, links]) => (
            <div key={category}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                {category}
              </h3>
              <ul className="mt-3.5 space-y-2">
                {links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-xs text-[#94A39F] transition-colors hover:text-white"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 border-t border-white/[0.06] pt-6 text-center text-xs text-[#647470]">
          © {new Date().getFullYear()} Viral Radar · Beta Aberto Gratuito. Todos os direitos
          reservados.
        </div>
      </div>
    </footer>
  );
}
