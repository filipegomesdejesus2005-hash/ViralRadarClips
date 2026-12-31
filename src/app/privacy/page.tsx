import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Lock, ShieldCheck, Trash2, Zap } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Política de Privacidade | Viral Radar',
  description:
    'Política de Privacidade, Segurança OAuth 2.0, Conformidade LGPD e Google API Services User Data Policy da plataforma Viral Radar.'
};

export default function PrivacyPolicyPage() {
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
              href="/terms"
              className="rounded-lg border border-white/[0.08] bg-[#0B1110]/90 px-3 py-1.5 text-zinc-300 transition hover:border-emerald-400/30 hover:text-white"
            >
              Termos de Uso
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
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            LGPD &amp; Conformidade OAuth 2.0 Oficial
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Política de Privacidade
          </h1>
          <p className="text-sm text-[#94A39F]">Última atualização: {lastUpdated}</p>
        </div>

        <div className="bento-card space-y-8 rounded-2xl border border-white/[0.06] bg-[#0B1110]/85 p-6 sm:p-10 text-sm leading-relaxed text-zinc-300">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">1. Visão Geral</h2>
            <p>
              O <strong>Viral Radar</strong> (&ldquo;Plataforma&rdquo;, &ldquo;nós&rdquo;) é uma aplicação web voltada para
              criadores de conteúdo e editores de cortes (&ldquo;clipadores&rdquo;) que auxilia na descoberta de
              transmissões ao vivo e clipes públicos da Twitch e da Kick, edição no formato vertical
              9:16 e publicação direta em contas conectadas pelo próprio usuário no{' '}
              <strong>TikTok</strong>, <strong>YouTube Shorts</strong> e{' '}
              <strong>Instagram Reels</strong>.
            </p>
            <p>
              Esta Política de Privacidade descreve de forma transparente quais dados coletamos,
              como utilizamos, protegemos e armazenamos credenciais OAuth, e como você pode revogar
              acessos ou excluir seus dados a qualquer momento, em conformidade com a{' '}
              <strong>Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)</strong>.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">
              2. Dados e Escopos OAuth Coletados por Plataforma
            </h2>
            <p>
              Coletamos exclusivamente os dados mínimos necessários quando você opta voluntariamente
              por autenticar ou conectar suas contas via protocolo oficial OAuth 2.0 / 2.1:
            </p>
            <ul className="list-disc space-y-2 pl-5 text-zinc-300">
              <li>
                <strong>Twitch (OAuth 2.0 — escopo <code>user:read:follows</code>):</strong> ID da
                conta, nome de exibição, foto de perfil pública e lista de canais seguidos para
                exibir lives e clipes no seu painel.
              </li>
              <li>
                <strong>Kick (OAuth 2.1 + PKCE — escopos <code>user:read</code>,{' '}
                <code>channel:read</code>):</strong> ID do usuário, nome de usuário, foto de perfil
                e canais acompanhados salvos na sua conta.
              </li>
              <li>
                <strong>
                  TikTok (Content Posting API v2 &amp; Display API v2 — escopos{' '}
                  <code>user.info.basic</code>, <code>video.publish</code>,{' '}
                  <code>user.info.stats</code>, <code>video.list</code>):
                </strong>{' '}
                identificador <code>open_id</code>, nome de exibição, <code>@username</code>, avatar,
                permissão para publicar vídeos curtos iniciados manualmente por você e leitura das
                estatísticas públicas do seu perfil e lista de vídeos publicados para exibição no
                painel <strong>Analytics TikTok</strong>.
              </li>
              <li>
                <strong>
                  YouTube / Google (YouTube Data API v3 — escopos{' '}
                  <code>youtube.readonly</code>, <code>youtube.upload</code>):
                </strong>{' '}
                ID, título e miniatura do seu canal do YouTube (para identificar a conta conectada na
                interface) e permissão para enviar vídeos como YouTube Shorts mediante sua ação
                explícita no formulário de publicação.
              </li>
              <li>
                <strong>
                  Instagram / Meta (Instagram Graph API — escopos <code>instagram_basic</code>,{' '}
                  <code>instagram_content_publish</code>, <code>pages_show_list</code>):
                </strong>{' '}
                ID, <code>@handle</code> e avatar da sua conta Instagram Business/Creator vinculada
                e permissão para publicar Reels solicitados por você.
              </li>
            </ul>
          </section>

          <section className="space-y-3 rounded-xl border border-purple-500/25 bg-purple-500/[0.06] p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Lock className="h-4 w-4 text-[#bf94ff]" />
              3. Conformidade com Google API Services User Data Policy (Limited Use)
            </h2>
            <p>
              O uso e a transferência pelo <strong>Viral Radar</strong> para qualquer outro
              aplicativo de informações recebidas das APIs do Google seguem estritamente a{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#d8b4fe] underline hover:text-white"
              >
                Google API Services User Data Policy
              </a>
              , incluindo os requisitos de <strong>Uso Limitado (Limited Use)</strong>, bem como a{' '}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#d8b4fe] underline hover:text-white"
              >
                Política de Privacidade do Google
              </a>
              :
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-zinc-200">
              <li>
                <strong>Nenhuma publicação automática sem consentimento:</strong> o Viral Radar
                jamais publica, altera ou exclui vídeos na sua conta do YouTube, TikTok ou Instagram
                sem que você selecione o vídeo, preencha os metadados (título, legenda, visibilidade)
                e clique manualmente em <em>Publicar</em>.
              </li>
              <li>
                <strong>Zero venda ou publicidade:</strong> nunca vendemos, alugamos ou transferimos
                dados de usuários ou tokens OAuth a corretores de dados, redes de anúncios ou
                terceiros.
              </li>
              <li>
                <strong>Zero treinamento de IA com dados privados:</strong> seus dados de conta e
                tokens OAuth nunca são utilizados para treinar modelos de inteligência artificial.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">
              4. Segurança, Criptografia de Tokens e Cookies
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Criptografia em repouso:</strong> todos os <code>access_token</code> e{' '}
                <code>refresh_token</code> de redes sociais ficam restritos exclusivamente ao
                servidor (backend), criptografados com <strong>AES-256-GCM</strong>, e jamais são
                expostos em código cliente (JavaScript do navegador) ou URLs públicas.
              </li>
              <li>
                <strong>Proteção CSRF e PKCE:</strong> todos os fluxos de conexão OAuth validam o
                parâmetro <code>state</code> assinado com HMAC-SHA256 em cookie{' '}
                <code>HttpOnly</code> e utilizam <code>PKCE (S256)</code> nas plataformas suportadas.
              </li>
              <li>
                <strong>Arquivos de mídia temporários:</strong> vídeos renderizados no Editor
                Vertical 9:16 para envio às APIs oficiais são armazenados apenas temporariamente
                durante o processamento do upload e removidos automaticamente por expiração (TTL).
              </li>
              <li>
                <strong>Cookies estritamente funcionais:</strong> utilizamos apenas cookies técnicos{' '}
                <code>HttpOnly</code> e <code>SameSite=Lax</code> indispensáveis para manter sua
                sessão autenticada. Não utilizamos cookies de rastreamento publicitário invasivo.
              </li>
            </ul>
          </section>

          <section id="exclusao-de-dados" className="scroll-mt-24 space-y-3 rounded-xl border border-white/[0.06] bg-[#0F1715]/80 p-5">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Trash2 className="h-4 w-4 text-rose-400" />
              5. Revogação de Acesso e Exclusão de Dados (Data Deletion Instructions)
            </h2>
            <p>
              Você possui controle integral sobre suas conexões e pode revogar permissões ou excluir
              seus dados imediatamente por qualquer um dos meios abaixo:
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <strong>Direto no Painel do Viral Radar (Instantâneo):</strong> acesse{' '}
                <code>/dashboard</code> → aba <strong>Integrações</strong> e clique em{' '}
                <strong>Desconectar</strong> no card do TikTok, YouTube ou Instagram (ou nos botões
                de desconexão de Twitch/Kick na barra lateral). O token é revogado junto ao provedor
                e removido imediatamente.
              </li>
              <li>
                <strong>Pelos painéis de segurança oficiais das plataformas:</strong>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-zinc-400">
                  <li>
                    <strong>Google / YouTube:</strong> revogue em{' '}
                    <a
                      href="https://myaccount.google.com/permissions"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#d8b4fe] underline hover:text-white"
                    >
                      https://myaccount.google.com/permissions
                    </a>
                    .
                  </li>
                  <li>
                    <strong>TikTok:</strong> abra o app TikTok → <em>Perfil</em> →{' '}
                    <em>Configurações e privacidade</em> → <em>Segurança e permissões</em> →{' '}
                    <em>Gerenciar permissões de apps</em> → remova o <strong>Viral Radar</strong>.
                  </li>
                  <li>
                    <strong>Twitch / Kick / Instagram:</strong> acesse as configurações de{' '}
                    <em>Conexões / Aplicativos e Sites</em> da respectiva plataforma e desconecte o
                    aplicativo.
                  </li>
                </ul>
              </li>
              <li>
                <strong>Solicitação de exclusão completa por e-mail:</strong> envie um e-mail para{' '}
                <a
                  href="mailto:filipegomesdejesus2005@gmail.com"
                  className="text-[#d8b4fe] underline hover:text-white"
                >
                  filipegomesdejesus2005@gmail.com
                </a>{' '}
                com o assunto <em>&ldquo;Exclusão de Dados — Viral Radar&rdquo;</em> informando seu{' '}
                <code>@username</code>. Processamos a remoção integral em até 48 horas úteis.
              </li>
            </ol>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">6. Contato do Controlador (DPO)</h2>
            <p>
              Para dúvidas sobre privacidade, proteção de dados (LGPD) ou integrações de API, entre
              em contato pelo e-mail:{' '}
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
