# Viral Radar — Memória Permanente do Projeto & Diretrizes Multi-Modelo

Este documento é carregado automaticamente pelo Antigravity e por agentes de IA (Gemini Carbon, Gemini Hydrogen, Gemini Neon, Claude Opus, Cursor, Codex) ao abrir o repositório em qualquer computador.

## 1. Identidade, Produção & Infraestrutura

- **Produto:** **Viral Radar** — SaaS para clipadores e streamers monitorarem lives e clipes virais da **Twitch** e **Kick**, editarem cortes verticais no **Estúdio 9:16** (com IA de câmera, enquadramento amplo Cinema-Fit até 100%, legendas dinâmicas automáticas por IA, frases/#tags fixas e marca d'água sutil) e publicarem direto no **TikTok** com painel completo de **Analytics TikTok**.
- **Idioma obrigatório:** Toda comunicação com o usuário e toda a interface de UI devem ser em **Português do Brasil (`pt-BR`)**.
- **Repositório GitHub:** `git@github.com:filipegomesdejesus2005-hash/ViralRadarClips.git` (branch `main`)
- **Produção Vercel:** `https://viralradarclips.vercel.app`
  - **Project ID:** `prj_dNkjY9jqATIl69JRczp5D91jf2UU`
  - **Team ID:** `team_fV3y6OtPeKCkW2ctohiwp6jh`
  - **Vercel Schedule ativo:** `tiktok-daily-snapshots` → `/api/schedules/tiktok-snapshots` (`0 6 * * *`, `America/Sao_Paulo`, autenticado via `Authorization: Bearer $CRON_SECRET` com `timingSafeEqual`).
- **Banco de Dados PostgreSQL (Supabase):**
  - **Project Ref:** `vjsncstteytelkasawoj` (região `sa-east-1` / AWS)
  - **Role da aplicação:** `viralradar_app` com Row-Level Security (RLS) ativo nas tabelas `social_accounts`, `social_publish_jobs`, `tiktok_account_daily_snapshots` e `tiktok_video_daily_snapshots`.

---

## 2. Arquitetura Técnica

- **Stack:** Next.js `16.5.0` (App Router + Turbopack) + React `19.2` + Tailwind CSS `v4` (`@theme` em `src/app/globals.css`) + Recharts `3.8` + Express `5.1` (`server.js` integrado via rotas proxy `src/app/api/[...path]/route.ts` e `src/app/auth/[...path]/route.ts`) + `ffmpeg-static` + `@vercel/blob` + `pg`.
- **Separação Estrita de Rotas (NUNCA fundir telas em abas únicas):**
  - `/` (`src/app/page.tsx` + `src/components/saas-landing-page/*`): Landing page pura em Dark SaaS Obsidian-Emerald (`#070B0A`), zero imagens externas de terceiros, sem botões de "acessar sem login / testar painel", destacando Analytics TikTok e sinalizando Reels/Shorts como `"Em breve"`.
  - `/clipes` (`src/components/dashboard/ClipsDiscoveryScreen.tsx` + `ClipsGrid.tsx`): **Tela principal padrão após login** (foco direto em clipes, sem gráficos ou dashboards chamativos de métricas), com filtro por streamer, período, ordenação, favoritos persistidos (`vr_favorite_clips_v1`), copiar link em 1 clique e botão para abrir no Estúdio 9:16.
  - `/dashboard` (`src/app/dashboard/page.tsx`): Rota de compatibilidade OAuth que redireciona automaticamente para `/clipes` preservando query params (a antiga aba `Visão Geral` com gráficos de métricas foi removida por decisão do usuário).
  - `/ao-vivo` (`src/components/dashboard/LiveMonitoringScreen.tsx`): Monitoramento dedicado de transmissões ao vivo (3 densidades persistidas `Cards | Compacto | Lista`, agrupamento `Multistream` Twitch+Kick, auto-sync 30s, drawer lateral de clipes e seção `Offline (N)` recolhida por padrão). Usa `loadClipsFeed: false` (`?include_clips=0`) para resposta ultra-rápida.
  - `/clipes` (`src/components/dashboard/ClipsDiscoveryScreen.tsx` + `ClipsGrid.tsx`): Garimpo de clipes virais com filtro por streamer, período, ordenação, favoritos persistidos (`vr_favorite_clips_v1`), copiar link em 1 clique e botão para abrir no Estúdio 9:16.
  - `/meus-clipes` (`src/components/dashboard/MyClipsPanel.tsx`): Duas visões: `Criados nas Lives` (varredura progressiva rápida `kk_offset` + colheita 0ms em memória de clipes criados pelo próprio usuário na Twitch/Kick) e `Enviados ao TikTok` (`GET /api/integrations/publish` mostrando histórico de jobs 9:16 publicados).
  - `/analytics` (`src/components/analytics/TikTokAnalyticsClient.tsx` + `src/lib/integrations/tiktokAnalytics.ts`): Painel Bento Grid independente conectado à **TikTok Display API v2** (`user.info.stats` + `video.list`), snapshots diários no Postgres e modo demo explícito opcional quando sem escopo. Envolto pelo `RadarWorkspaceShell` para manter a sidebar completa.
  - `/integracoes` (`src/components/dashboard/IntegrationsPanel.tsx`): Gerenciamento OAuth 2.0/2.1 de contas de publicação (TikTok ativo com escopos de postagem + analytics; YouTube Shorts e Instagram Reels travados visualmente como `"Em breve"`).
  - `/privacy` & `/terms` (`src/app/privacy/page.tsx`, `src/app/terms/page.tsx`): Páginas públicas de conformidade LGPD, Google Limited Use, Meta e TikTok (Content Posting API v2 + Display API v2).

---

## 3. Regras Inegociáveis do Produto (Decisões do Usuário)

1. **YouTube Shorts & Instagram Reels = `"Em breve"` na UI, código backend 100% preservado:**
   - Os botões de Reels e Shorts na UI (`IntegrationsPanel`, `VerticalEditorModal`, Landing) devem permanecer bloqueados com selo `"Em breve"`.
   - **JAMAIS exclua** as rotas `src/app/api/auth/instagram/*`, `src/app/api/instagram/publish/*`, `src/lib/integrations/providers/youtube.ts`, `src/lib/integrations/providers/instagram.ts`, `InstagramPublishModal.tsx` ou `SocialPublishModal.tsx` (validadas pelos testes de integração).
2. **Estúdio Vertical 9:16 (`src/components/dashboard/VerticalEditorModal.tsx`):**
   - **Celular fixo:** O preview 9:16 fica fixo à esquerda (`h-[94dvh]`) e **não pode rolar para fora da visão** quando o usuário rola as configurações à direita.
   - **Não fechar ao clicar fora:** Clicar no backdrop escuro fora do modal **nunca** fecha o clipe em edição (evita perda acidental de edição).
   - **Enquadramento Livre até 100% (`Cinema-Fit` 1:1):** Nada de zoom fechado travado em 31%/48%. O padrão abre em `72%` confortável e permite até `100%` da tela 16:9 sem esticar nem achatar (usa fundo desfocado suave + vídeo nítido centralizado tanto no `<canvas>` quanto no `buildCinemaFitZoneFilter` do FFmpeg).
   - **Legendas Dinâmicas por IA (`Legendas IA`):** Transcrição híbrida (Cloud Whisper Turbo opcional via `/api/integrations/captions/transcribe` quando `GROQ_API_KEY`/`OPENAI_API_KEY` existir, com fallback automático 100% gratuito para Whisper Neural WebGPU/WASM em Web Worker no navegador em `src/lib/browserWhisperCaptions.ts`, além de auto-sincronização manual de texto). Gravadas pixel-perfect no MP4 via sprites PNG RGBA temporizados (`enable='between(t,START,END)'`).
   - **Logo restrita + Frases/#Tags Fixas:** A aba de imagem aceita **estritamente** 1 logo/marca d'água estática (PNG/WebP/SVG/JPG <= 2 MB, bloqueando GIF/vídeo/banners, escala `8%` a `32%`). Frases e `#tags` recentes/fixas (`src/lib/studioPresets.ts`) auto-prefixam `#` sem precisar digitar `#` toda vez.
   - **Marca d'água oficial `"Viral Radar"` obrigatória:** Todo vídeo exportado ou publicado recebe a marca d'água escrita sutil e translúcida `"Viral Radar"` (`src/lib/integrations/viralRadarWatermark.ts`, opacidade discreta ~29% para não atrapalhar o vídeo).
3. **FFmpeg & Memória Serverless (`src/lib/integrations/mediaPipeline.ts`):**
   - Todo encode `libx264` passa pelo semáforo `withFfmpegConcurrencyLimit` (`MAX_CONCURRENT_FFMPEG = 2`) e usa `-threads 2` para evitar estouro de RAM (OOM) durante envios seguidos na Fila Turbo.
   - Limpeza automática de `/tmp` e blobs temporários a cada 5 minutos (`services/blobStorageManager.js`).
4. **Regras Críticas das APIs Externas:**
   - **TikTok Content Posting API v2:** Vídeos `<= 64 MB` enviam em **1 único chunk** (`chunk_size = video_size`, `total_chunk_count = 1`). Vídeos `> 64 MB` usam `total_chunk_count = Math.floor(video_size / chunk_size)` (nunca `Math.ceil`; os bytes restantes vão anexados ao último chunk). Redirect URI oficial em produção: `https://viralradarclips.vercel.app/api/auth/tiktok/callback`.
   - **Kick Anti-429 (`services/kickUnofficialApi.js`):** Cache por canal de 7 minutos, fila com concorrência limitada + delay + headers de navegador + `Retry-After` backoff + fallback para cache stale sem derrubar os demais canais.
   - **Arquivos legados exigidos pelos testes:** Nunca exclua `legacy-public/*` (usado pelo `server.js` em modo de teste Express isolado) nem os arquivos `public/tiktok*.txt` (verificação de domínio do TikTok for Developers).

---

## 4. Design System — Obsidian-Emerald + Electric Violet

- **Tipografia (`src/app/layout.tsx` + `src/app/globals.css`):**
  - `Inter` em `--font-sans` para 100% da interface (`body`, títulos, menus, botões, nomes).
  - `JetBrains Mono` em `--font-mono` com `tabular-nums` **exclusivamente** para números, métricas, contagens de viewers, durações e timestamps.
- **Paleta & Superfícies:**
  - Canvas: `#070B0A` com brilhos radiais sutis esmeralda (`rgba(16,185,129,0.09)`) e violeta (`rgba(139,92,246,0.07)`).
  - Bento Cards: `bg-[#0B1110]/85 backdrop-blur-xl rounded-2xl border border-white/[0.06]` (classe utilitária `.bento-card`).
  - Semântica: Rosa/vermelho (`rose-500`) **somente** para o badge `LIVE`; Esmeralda (`#10B981` / `#34D399`) para status saudável (`Sync`), métricas primárias e **Kick**; Violeta elétrico (`#7C3AED` / `#8B5CF6`) para **Twitch**, `Multistream` e barras de engajamento.
  - Nunca adicione banners cinzas de largura total no topo durante `Sync` (o estado de sync fica apenas no pill `Sync` da Top Bar).

---

## 5. Arquivo Completo de Memória Multi-Modelo (Migração de Computador)

Toda a memória histórica acumulada pelos modelos **Gemini Carbon**, **Gemini Hydrogen**, **Gemini Neon** e **Claude Opus 5.5** está versionada em `.agents/memory/` (100% sanitizada sem segredos em texto puro):

- [01_NEW_COMPUTER_SETUP.md](./.agents/memory/01_NEW_COMPUTER_SETUP.md) — Passo a passo rápido para restaurar `.env` da Vercel (`npx vercel env pull`), plugins e banco no computador novo.
- [02_CHECKPOINTS_MULTI_MODEL.md](./.agents/memory/02_CHECKPOINTS_MULTI_MODEL.md) — Todos os 10 Checkpoints estruturados de engenharia (de `03/12/2026` a `31/12/2026`).
- [03_CONVERSATION_HISTORY_MAIN.md](./.agents/memory/03_CONVERSATION_HISTORY_MAIN.md) — Histórico cronológico completo dos 107 turnos da conversa principal (`2c41c54b-c5df-4dae-8868-2cde0b44c9b6`) com identificação de cada modelo utilizado.
- [04_SECONDARY_CONVERSATIONS_AND_SUBAGENTS.md](./.agents/memory/04_SECONDARY_CONVERSATIONS_AND_SUBAGENTS.md) — Histórico da conversa secundária (`17bd0427-bf66-469c-a568-a4517b12cf21`) e relatório completo do subagente Auditor de UX (`9ade1c4c-14ee-489f-8483-292cef26f40e`).

### Validação obrigatória antes de qualquer deploy/push
Sempre execute `npm test && npm run build` (todos os 24 testes de integração em `tests/integration.test.js` + build Next.js devem passar com código `0`).
