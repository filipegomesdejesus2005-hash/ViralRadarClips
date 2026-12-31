import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText, Zap } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Termos de Uso | Viral Radar',
  description:
    'Termos de Uso e Condições de Serviço da plataforma Viral Radar para criadores de conteúdo e editores de clipes.'
};

export default function TermsOfServicePage() {
  const lastUpdated = '31 de dezembro de 2026';

  return (
    <div className="min-h-screen bg-[#070B0A] text-[#F4F7F6] selection:bg-emerald-500/30">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#070B0A]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/25 to-emerald-500/20 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.2)]">
              <Zap className="h-4 w-4 fill-current" />
            </span>
            <span className="text-sm font-bold tracking-tight text-white">Viral Radar</span>
          </Link>

          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href="/privacy"
              className="rounded-lg border border-white/[0.08] bg-[#0B1110]/90 px-3 py-1.5 text-zinc-300 transition hover:border-emerald-400/30 hover:text-white"
            >
              Política de Privacidade
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 bg-violet-500/15 px-3 py-1.5 text-violet-200 transition hover:bg-violet-500/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Início
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-10 space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-semibold text-violet-300">
            <FileText className="h-3.5 w-3.5" />
            Termos de Serviço
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Termos de Uso
          </h1>
          <p className="text-sm text-[#94A39F]">Última atualização: {lastUpdated}</p>
        </div>

        <div className="bento-card space-y-8 rounded-2xl border border-white/[0.06] bg-[#0B1110]/85 p-6 sm:p-10 text-sm leading-relaxed text-zinc-300">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">1. Aceitação dos Termos</h2>
            <p>
              Ao acessar ou utilizar o <strong>Viral Radar</strong>, você concorda integralmente com
              estes Termos de Uso e com a nossa{' '}
              <Link href="/privacy" className="text-[#d8b4fe] underline hover:text-white">
                Política de Privacidade
              </Link>
              . Caso não concorde com qualquer disposição aqui descrita, não utilize a plataforma.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">
              2. Objeto do Serviço e Integrações de Terceiros
            </h2>
            <p>
              O Viral Radar oferece ferramentas de monitoramento de métricas de clipes públicos e
              transmissões ao vivo (Twitch e Kick), um Estúdio Vertical 9:16 com enquadramento,
              legendas dinâmicas e marca d&apos;água, e integração opcional via OAuth 2.0 para
              publicação e acompanhamento analítico de desempenho em contas do{' '}
              <strong>TikTok</strong> (Content Posting API v2 e Display API v2), além de suporte
              preparado para <strong>YouTube Shorts</strong> e <strong>Instagram Reels</strong>.
            </p>
            <p>
              Ao conectar ou utilizar integrações com plataformas terceiras no Viral Radar, você
              também concorda em cumprir os respectivos termos oficiais de cada serviço:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>YouTube API Services:</strong> ao usar a integração do YouTube no Viral
                Radar, você concorda em estar vinculado aos{' '}
                <a
                  href="https://www.youtube.com/t/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#d8b4fe] underline hover:text-white"
                >
                  Termos de Serviço do YouTube (YouTube Terms of Service)
                </a>
                .
              </li>
              <li>
                <strong>TikTok:</strong> sujeito aos{' '}
                <a
                  href="https://www.tiktok.com/legal/page/row/terms-of-service/pt-BR"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#d8b4fe] underline hover:text-white"
                >
                  Termos de Serviço do TikTok
                </a>{' '}
                e às Diretrizes da Comunidade do TikTok.
              </li>
              <li>
                <strong>Twitch, Kick e Instagram (Meta):</strong> sujeito aos respectivos Termos de
                Serviço e Diretrizes da Comunidade de cada plataforma.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">
              3. Responsabilidade pelo Conteúdo e Direitos Autorais
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Titularidade e autorização:</strong> você é o único responsável por todos os
                clipes, cortes, títulos, legendas, áudios e hashtags que editar, baixar ou publicar
                por meio do Viral Radar.
              </li>
              <li>
                Você declara possuir os direitos necessários, licença ou autorização dos criadores
                originais das transmissões antes de republicar cortes em plataformas como TikTok,
                YouTube Shorts ou Instagram Reels, isentando o Viral Radar de reclamações de
                direitos autorais (DMCA) ou uso indevido de imagem.
              </li>
              <li>
                <strong>Ação iniciada pelo usuário:</strong> toda publicação ocorre exclusivamente
                por comando manual seu, cabendo a você revisar o vídeo, o texto e o nível de
                privacidade antes de confirmar o envio.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">4. Uso Aceitável e Proibições</h2>
            <p>É expressamente proibido utilizar o Viral Radar para:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Publicar spam, conteúdo ilegal, discurso de ódio, assédio, desinformação ou material
                que viole as diretrizes de TikTok, YouTube, Instagram, Twitch ou Kick;
              </li>
              <li>
                Tentar burlar limites de taxa (rate limits), cotas de uso, controles de autenticação
                ou mecanismos de segurança da aplicação ou das APIs integradas;
              </li>
              <li>
                Automatizar postagens em massa abusivas ou operar contas falsas/não autorizadas.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">
              5. Disponibilidade, Cotas e Limitação de Responsabilidade
            </h2>
            <p>
              O serviço é fornecido &ldquo;no estado em que se encontra&rdquo; (<em>as is</em>). Como o Viral
              Radar depende da disponibilidade de APIs externas (Twitch, Kick, TikTok, Google/YouTube
              e Meta), eventuais alterações, instabilidades ou limites impostos por essas plataformas
              podem afetar funcionalidades específicas sem aviso prévio.
            </p>
            <p>
              Você pode encerrar o uso e desconectar suas contas a qualquer momento na seção{' '}
              <strong>Integrações</strong> do painel, conforme detalhado em nossa{' '}
              <Link
                href="/privacy#exclusao-de-dados"
                className="text-[#d8b4fe] underline hover:text-white"
              >
                Política de Privacidade e Exclusão de Dados
              </Link>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">6. Legislação Aplicável e Contato</h2>
            <p>
              Estes Termos são regidos pelas leis da República Federativa do Brasil. Dúvidas ou
              solicitações jurídicas podem ser encaminhadas para:{' '}
              <a
                href="mailto:filipegomesdejesus2005@gmail.com"
                className="font-medium text-[#d8b4fe] underline hover:text-white"
              >
                filipegomesdejesus2005@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
