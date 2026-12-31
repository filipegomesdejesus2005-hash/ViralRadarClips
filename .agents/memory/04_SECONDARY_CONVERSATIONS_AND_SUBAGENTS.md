# Conversas Secundárias e Subagentes — Viral Radar

## Conversa Secundária — Integração Treg.to Viral Radar (03/12/2026)
- **Conversation ID:** `17bd0427-bf66-469c-a568-a4517b12cf21`

### Pedido #1 (2026-12-03T14:27:53Z)

adicione isso na DashBoard mantendo as funcionalidades atuais.
Quero que modifique na DashBoard que na funcionalidade da Kick apareça somente pessoas que você  segue  na parte de transmissão ao vivo e CLips Viriais

# OBJETIVO: Integrar o treg.to ao Viral Radar (Full-Stack + Verificação E2E)

Você está atuando como Arquiteto e Engenheiro Full-Stack Sênior no projeto **Viral Radar** (Next.js / React / TypeScript).
Sua tarefa é implementar **4 módulos funcionais completos** conectados à API do **treg.to** (`https://treg.to`), **preservando 100% das funcionalidades existentes da Dashboard e do Editor de Clipes 9:16**.

---

## REGRAS DE EXECUÇÃO NO ANTIGRAVITY

1. **Planejamento Primeiro (Implementation Plan):**
   - Antes de modificar qualquer arquivo, gere um plano técnico detalhado listando:
     - A estrutura atual mapeada do projeto (`app/` ou `pages/`, componentes da Dashboard e Editor 9:16).
     - Os **IDs exatos e reais dos endpoints** descobertos via consulta ao catálogo vivo do `treg.to`.
     - Os arquivos que serão criados e os pontos exatos de inserção aditiva na UI existente.
2. **Garantia Absoluta de Não-Regressão (Zero Quebra):**
   - **NÃO altere, remova ou quebre** o painel de streamers seguidos da Twitch, busca/listagem de VODs, editor Canvas 9:16, detecção facial por IA, enquadramento manual, controles de duração ou o botão original de download MP4.
   - Todas as adições devem ser modulares e ter **degradação graciosa**: se `TREG_TOKEN` estiver ausente, inválido ou sem saldo, os módulos novos devem exibir um estado amigável na UI sem nunca gerar erro não tratado ou travar a aplicação.
3. **Proibição de Invenção de Endpoints:**
   - Use o terminal ou `fetch` para consultar `https://treg.to/catalog/search?q=<termo>` e `https://treg.to/catalog/endpoints/<id>` antes de escrever código. Valide métodos HTTP, query/body params e schemas reais.

---

## ESPECIFICAÇÃO TÉCNICA

### 1. Cliente Central Seguro (`lib/treg.ts`)
Crie um wrapper server-side único para toda comunicação com `https://treg.to`:
- **Autenticação:** Header `X-Treg-Token: process.env.TREG_TOKEN` (jamais expor no client-side ou usar `NEXT_PUBLIC_`).
- **Rastreamento por Usuário (`X-Treg-Meta`):** Envie obrigatoriamente `customer=<userId>, feature=<nome>` em toda chamada (sanitizado: apenas `[a-zA-Z0-9._-:]`, max 128 chars, nunca formato de e-mail para evitar `422`). Extraia o `userId` da sessão/autenticação existente no backend (ou fallback seguro de sessão).
- **Proteção de Custo e Idempotência:**
  - Envie `X-Treg-Route-Max-Cost` (ex: `"0.05"` para consultas, `"0.15"` para publicação).
  - Suporte `Idempotency-Key` nas chamadas de escrita/publicação.
- **Auditoria e Erros:**
  - Registre em log estruturado (e no banco de dados se o projeto já usar ORM/DB) os headers `X-Treg-Call-Id` e `X-Treg-Cost-Micro`.
  - Verifique `X-Treg-Error: 1` para diferenciar falhas do gateway treg vs. provedor upstream.
  - Mapeie `429 tag_spend_cap_reached` para um erro tipado `QUOTA_EXCEEDED` na UI. Nunca vaze erros brutos de saldo da conta principal (`402 insufficient_balance`, `429 platform_daily_cap_reached`) para o usuário final.

### 2. Os 4 Módulos Funcionais (Backend API Routes + Componentes React)

1. **Radar de Tendências e Áudios Virais (`GET /api/treg/trends` + `components/treg/ViralTrendsRadar.tsx`):**
   - Consulta tendências reais (TikTok, YouTube Shorts, X) por região (`BR`) e nicho com **cache server-side de 1 hora** (`revalidate: 3600` ou cache em memória TTL) para evitar chamadas duplicadas.
   - Adiciona uma nova aba/seção na Dashboard exibindo áudios em alta, métricas, link de referência e botão de cópia rápida de ideia de hook.

2. **Publicação Direta do Clipe 9:16 (`POST /api/treg/publish` + `components/treg/DirectPublishModal.tsx`):**
   - Integra os endpoints de publicação social do catálogo do treg (ex: Postiz para TikTok, Instagram Reels, YouTube Shorts, X) suportando `Idempotency-Key`.
   - Adiciona um botão **"Publicar Direto"** ao lado do botão já existente de **Baixar MP4** no final do Editor 9:16 (mantendo o download MP4 intacto). Abre um modal com seleção de redes, edição de título/legenda/hashtags e feedback de status.

3. **Espião de Concorrentes e Gerador de Hooks (`POST /api/treg/insights` + `components/treg/CompetitorInsightsPanel.tsx`):**
   - Recebe URL de vídeo viral ou `@` de criador (YouTube, TikTok, Instagram, X), busca estatísticas públicas e minera os principais comentários via treg.
   - Adiciona uma aba/painel na Dashboard exibindo métricas do perfil/vídeo, top comentários engajados e sugestões clicáveis de ganchos (hooks de 3s) e títulos.

4. **Controle de Limites e Consumo por Plano (`GET /api/treg/usage`, `POST /api/treg/budget` + `components/treg/UsageQuotaBadge.tsx`):**
   - Consulta `GET https://treg.to/orgs/${process.env.TREG_ORG_ID}/usage/by-tag?key=customer&days=30` (validando `attributed_micro + unattributed_micro === total_micro`) e retorna apenas o consumo do usuário logado.
   - Rota administrativa protegida por `ADMIN_SECRET` que configura tetos diários por plano via `PUT https://treg.to/orgs/${process.env.TREG_ORG_ID}/budgets/customer/${customerId}` (`daily_cap_micro`: ex. Free = `100000`, Pro = `2000000`).
   - Exibe barra discreta de cota diária na Dashboard e aviso amigável de upgrade quando atingir `QUOTA_EXCEEDED`.

### 3. Configuração de Ambiente
Atualize `.env.example` (preservando `.env` existente) com:
```env
TREG_TOKEN=trg_live_seu_token_aqui
TREG_ORG_ID=seu_org_id_aqui
ADMIN_SECRET=sua_chave_admin_interna

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:32:31Z)

Preparei o plano técnico detalhado no artefato [implementation_plan.md](file:///home/mclovin/.gemini/antigravity/brain/17bd0427-bf66-469c-a568-a4517b12cf21/implementation_plan.md), já com todos os **endpoints reais validados no catálogo vivo do `treg.to`**, o mapeamento da arquitetura atual (`Next.js 16` + `server.js` Express) e o ajuste para que a **Kick exiba somente canais seguidos** em **Transmissões ao Vivo** e **Clipes Virais**.

Nenhuma alteração foi feita nos arquivos do projeto ainda. Revise o plano e clique em **Proceed** (ou me avise se quiser ajustar algo) para iniciar a implementação completa + verificação E2E.

### Pedido #2 (2026-12-03T14:33:29Z)



### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:34:17Z)

Atualizei `.env.example` e `server.js` para suportar o modo `followed_only=1` na Kick e delegar o body parsing de `/api/treg/*` ao Next.js App Router. Agora vou criar o cliente server-side seguro `src/lib/treg.ts`.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:35:03Z)

Criei o cliente central seguro em [treg.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/lib/treg.ts) com sanitização de `X-Treg-Meta`, auditoria estruturada, mapeamento de `QUOTA_EXCEEDED` e cache server-side. Agora vou implementar as rotas de API `/api/treg/*`.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:38:13Z)

Criei o cliente central seguro [src/lib/treg.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/lib/treg.ts) com sanitização de `X-Treg-Meta`, proteção de custo, auditoria estruturada, mapeamento de `QUOTA_EXCEEDED` e cache TTL. Agora vou implementar as rotas de API em `/api/treg/*`.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:40:14Z)

As 5 rotas de API em `/api/treg/*` (`trends`, `publish`, `insights`, `usage` e `budget`) foram criadas. Agora vou construir os 4 componentes React em `src/components/treg/`.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:42:00Z)

Os 4 componentes em `src/components/treg/` foram criados. Agora vou integrá-los de forma aditiva na Dashboard e no Editor Vertical 9:16, além de conectar o filtro estrito de canais seguidos da Kick.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:43:29Z)

Integrei os 4 módulos do `treg.to` na Dashboard e no Editor Vertical 9:16, além do filtro de somente canais seguidos da Kick. Agora vou rodar os testes automatizados e o build do Next.js para validar tudo.

### Resposta — Gemini Neon (gemini-4-neon-medium) (2026-12-03T14:45:45Z)

Implementação concluída com **0 regressões** nas funcionalidades existentes da Dashboard e do Editor Vertical 9:16.

### 1. Kick na Dashboard — Somente Canais Seguidos
- [server.js](file:///home/mclovin/Documentos/radar_clipes_twitch/server.js):
  - `GET /api/kick/livestreams?followed_only=1` retorna **apenas** canais seguidos da Kick (sem misturar transmissões globais/aleatórias).
  - Middleware `express.json()` ajustado para pular `/api/treg/*`, permitindo que as rotas Next.js App Router façam parsing nativo do corpo JSON.
- [DashboardClient.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/dashboard/DashboardClient.tsx):
  - `fetchKickLivestreams` agora consulta `/api/kick/livestreams?limit=12&followed_only=1` e filtra defensivamente `is_followed === true`.
  - `fetchKickFeed` agora consulta `/api/kick/feed?...&scope=followed` e filtra defensivamente `is_followed === true` (exibindo apenas clipes de canais seguidos da Kick).

---

### 2. Integração Full-Stack `treg.to` (4 Módulos + Cliente Seguro)
- **Cliente central server-side:** [src/lib/treg.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/lib/treg.ts)
  - Autenticação exclusiva via `process.env.TREG_TOKEN` (`X-Treg-Token`), rastreamento sanitizado `X-Treg-Meta: customer=<id>, feature=<nome>` (sem e-mails, apenas `[a-zA-Z0-9._-:]`, max 128 chars), `X-Treg-Route-Max-Cost`, `Idempotency-Key`, log estruturado com `X-Treg-Call-Id` e `X-Treg-Cost-Micro`, detecção de `X-Treg-Error: 1`, mapeamento de `429 tag_spend_cap_reached` → `QUOTA_EXCEEDED` e mascaramento de erros de saldo da conta principal (`402`/`429 platform_daily_cap_reached`).
- **Módulo 1 — Radar de Tendências e Áudios Virais:**
  - [src/app/api/treg/trends/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/trends/route.ts) (`tikhub.x.tiktok-app-v3-fetch-music-chart-list`, `anyapi.tiktok.trending_hashtags`, `anyapi.youtube.trending_shorts`, `anyapi.twitter.trends` com cache server-side de 1h)
  - [src/components/treg/ViralTrendsRadar.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/treg/ViralTrendsRadar.tsx)
- **Módulo 2 — Publicação Direta do Clipe 9:16:**
  - [src/app/api/treg/publish/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/publish/route.ts) (`postiz.postiz.channels.list`, `postiz.postiz.media.upload`, `postiz.postiz.post.create` com `Idempotency-Key`)
  - [src/components/treg/DirectPublishModal.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/treg/DirectPublishModal.tsx)
  - Botão **Publicar Direto** adicionado em [VerticalEditorModal.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/dashboard/VerticalEditorModal.tsx) mantendo **Renderizar e Baixar 9:16** intacto.
- **Módulo 3 — Espião de Concorrentes e Gerador de Hooks:**
  - [src/app/api/treg/insights/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/insights/route.ts) (YouTube, TikTok, Instagram e X via `treg.youtube.*`, `treg.tiktok.*`, `treg.instagram.*`, `treg.x.user.profile` e `scrapecreators.x.v1-twitter-tweet`)
  - [src/components/treg/CompetitorInsightsPanel.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/treg/CompetitorInsightsPanel.tsx)
- **Módulo 4 — Controle de Limites e Consumo por Plano:**
  - [src/app/api/treg/usage/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/usage/route.ts) (consulta `/orgs/${TREG_ORG_ID}/usage/by-tag?key=customer&days=30`, valida `attributed_micro + unattributed_micro === total_micro` e retorna apenas o consumo do usuário logado)
  - [src/app/api/treg/budget/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/budget/route.ts) (protegido por `ADMIN_SECRET`, configura `daily_cap_micro` via `PUT /orgs/${TREG_ORG_ID}/budgets/customer/${customerId}`)
  - [src/components/treg/UsageQuotaBadge.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/treg/UsageQuotaBadge.tsx) integrado em [DashboardSidebar.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/dashboard/DashboardSidebar.tsx)
- **Ambiente:** [.env.example](file:///home/mclovin/Documentos/radar_clipes_twitch/.env.example) atualizado com `TREG_TOKEN`, `TREG_ORG_ID` e `ADMIN_SECRET` (`.env` existente preservado).

---

### 3. Verificação Realizada
- **`npm test`:** `5/5` testes passando em [tests/integration.test.js](file:///home/mclovin/Documentos/radar_clipes_twitch/tests/integration.test.js), incluindo novo teste validando que `followed_only=1` e `scope=followed` excluem canais não seguidos da Kick.
- **`npm run build`:** Build de produção Next.js 16.5.0 + verificação TypeScript strict concluídos com sucesso (0 erros).
- **Verificação E2E (`server.js` + Next.js em produção):** Validados login rápido, renderização de `/dashboard`, filtros estritos da Kick e degradação graciosa de `/api/treg/trends`, `/api/treg/publish` (`GET`/`POST`), `/api/treg/insights` (`POST`), `/api/treg/usage` e proteção `401` de `/api/treg/budget` sem `ADMIN_SECRET`.

### Pedido #3 (2026-12-03T15:23:43Z)

Escreva todo o código agora sem ficar só planejando. Implemente o fluxo completo de **Envio Direto para o TikTok** na parte de clipes e no Editor 9:16 do **Viral Radar**, integrando com o **treg.to** e mantendo intacto o botão original de download MP4 e todo o resto da Dashboard.

### Passo 1: Crie/Atualize a rota `app/api/treg/publish/route.ts` (Backend)
- Deve aceitar `POST` com `multipart/form-data` recebendo:
  - `video`: arquivo `File`/`Blob` (.mp4) gerado pelo editor 9:16 (ou `videoUrl` caso seja um clipe já hospedado).
  - `caption`: string (legenda do vídeo).
  - `hashtags`: string (ex: `#twitch #clips #viral`).
  - `privacy`: `"PUBLIC" | "FRIENDS" | "PRIVATE"`.
  - `idempotencyKey`: string única para evitar posts duplicados.
- Monte a requisição para a API do `treg.to` (`https://treg.to/call/postiz.posts.create` ou o endpoint de publicação do Postiz/TikTok configurado em `process.env.TREG_TIKTOK_ENDPOINT`) enviando os headers:
  - `X-Treg-Token: process.env.TREG_TOKEN || ""`
  - `X-Treg-Meta: customer=viral_radar_user, feature=tiktok_publish`
  - `X-Treg-Route-Max-Cost: "0.15"`
  - `Idempotency-Key: idempotencyKey`
- **Tratamento inteligente:**
  - Se `TREG_TOKEN` não estiver no `.env`, retorne `{ ok: false, needsSetup: true, message: "Configure TREG_TOKEN no .env e conecte sua conta TikTok no painel do treg.to (Postiz OAuth) para publicar ao vivo." }` com status `200` (para a UI mostrar o aviso limpo sem dar erro 500).
  - Se o `treg.to` responder sucesso, retorne `{ ok: true, postUrl, callId: res.headers.get("X-Treg-Call-Id") }`.

### Passo 2: Crie o componente `components/treg/TikTokPublishModal.tsx` (Visual estilo treg.to / Vercel Dark)
- Estilização obrigatória: fundo `#09090B` (`bg-zinc-950`), bordas finas `border-zinc-800`, textos principais `text-zinc-100`, metadados e contadores em `font-mono tabular-nums`, badges em verde `emerald-400`.
- Props: `{ isOpen: boolean; onClose: () => void; videoBlob: Blob | null; videoUrl?: string; defaultTitle?: string }`.
- O modal deve conter:
  1. **Preview vertical 9:16** do clipe pronto (usando `URL.createObjectURL(videoBlob)` ou `videoUrl` com `<video controls loop muted playsInline className="aspect-[9/16] max-h-72 rounded-lg border border-zinc-800 bg-black" />`).
  2. Campo de **Legenda** (textarea com contador de caracteres em `font-mono`, limite 2200).
  3. Campo de **Hashtags** com chips clicáveis rápidos (`#twitch`, `#clips`, `#gaming`, `#fyp`, `#viral`).
  4. Seletor de **Privacidade** (`Público`, `Amigos`, `Privado`).
  5. Botão principal **"Publicar no TikTok"** (`bg-zinc-100 text-zinc-950 hover:bg-white font-medium`) com estado de loading ("Enviando para o TikTok..."), estado de sucesso com link do post e aviso claro caso falte configurar o `TREG_TOKEN` / OAuth.

### Passo 3: Conecte na parte de Clipes e no Editor 9:16 (Sem quebrar nada)
1. **No Editor 9:16:** Localize onde o vídeo MP4 final (`Blob`) é gerado para download.
   - Salve esse `Blob` gerado em um estado (ex: `exportedBlob`), sem alterar o funcionamento do botão atual de **Baixar MP4**.
   - Adicione logo ao lado do botão de download um botão **"Enviar para o TikTok"** (ícone minimalista + texto, estilo `border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-100`).
   - Ao clicar, se o vídeo ainda não foi renderizado, dispare a renderização e abra o `TikTokPublishModal` passando o `Blob` pronto.
2. **Na lista/cards de Clipes da Dashboard:** Adicione também um botão compacto **"TikTok"** em cada card de clipe que abre o `TikTokPublishModal` passando a `videoUrl` e o título do clipe já preenchidos.

### Passo 4: Finalização
- Adicione `TREG_TOKEN=` e `TREG_TIKTOK_ENDPOINT=postiz.posts.create` no `.env.example`.
- Rode `npm run build` agora e corrija qualquer erro de TypeScript ou importação até o build passar 100% limpo.

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:24:55Z)

Corrigindo o nome do cookie da Kick no cliente treg (era `kick_sid`, o real é `radar_kick_sid`) e adicionando um helper para o customer da publicação no TikTok:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:25:05Z)

Agora a rota de staging de mídia (o Postiz só aceita mídia por URL HTTPS pública) e a rota de publicação com suporte a `multipart/form-data`:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:25:59Z)

Agora o modal estilo Vercel Dark:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:26:41Z)

Agora o Editor 9:16 — refatoro a gravação para retornar o `Blob` (o download continua idêntico) e adiciono o botão do TikTok:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:27:11Z)

Agora o botão **TikTok** nos cards de clipes e a conexão na Dashboard:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:27:50Z)

Build limpo. Agora uma verificação real no servidor: multipart sem token e o fluxo completo com um gateway treg.to simulado (fetch interceptado só neste teste):

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:28:05Z)

Agora o caminho de sucesso, com um mock do gateway treg.to pré-carregado (intercepta só `https://treg.to/*`) para validar headers, staging e payload do Postiz:

### Resposta — Claude Opus 5.5 (claude-opus-5-5-medium) (2026-12-03T15:28:28Z)

O envio direto para o TikTok está pronto no Editor 9:16 e nos cards de clipes. `npm run build` passou sem erros de TypeScript e os 5 testes de integração continuam passando. Nada foi testado contra uma conta real do treg.to ou do TikTok: o fluxo de sucesso foi validado com o gateway treg.to simulado.

**Para publicar de verdade você precisa de três coisas:**
- `TREG_TOKEN` no `.env`.
- Sua conta TikTok conectada no Postiz pelo painel do treg.to.
- `PUBLIC_BASE_URL`: o endereço HTTPS público deste servidor (um domínio ou túnel). O Postiz só importa vídeo a partir de um link HTTPS público. Clipes da Twitch já têm esse link e funcionam sem isso. O vídeo renderizado no editor e os clipes da Kick ficam salvos só no seu servidor, então dependem dessa variável. Se ela faltar, o modal mostra um aviso explicando o que configurar.

**Pontos em que me afastei do que você pediu:**
- **ID do endpoint:** `postiz.posts.create` não existe no catálogo (o treg.to responde 404 e sugere `postiz.postiz.post.create`). Coloquei o ID real no `.env.example`, e o código troca o nome antigo pelo real automaticamente.
- **`X-Treg-Meta`:** uso `customer=viral_radar_user` só quando não há sessão. Com usuário logado, vai o ID da sessão, senão a barra de cota e os tetos por usuário que já existem param de funcionar. Se quiser o valor fixo sempre, é uma linha.
- **Formato do vídeo:** o editor grava em WebM, não MP4. Mantive assim para não mexer no download original. O Postiz converte para MP4 1080p H.264 na importação.
- **Link do post:** o TikTok processa a publicação em segundo plano, então o link pode não vir na resposta. Nesse caso o modal avisa que o post vai aparecer no seu perfil.

**O que foi feito:**
- **Backend** ([publish/route.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/publish/route.ts)): o `POST` agora aceita `multipart/form-data` com `video` ou `videoUrl`, `caption`, `hashtags`, `privacy` e `idempotencyKey`. A rota acha sua conta TikTok no Postiz, importa o vídeo e publica na hora, com `Idempotency-Key`. O envio em JSON do modal "Publicar Direto" continua igual.
- **Sem `TREG_TOKEN`:** a rota responde `{ ok: false, needsSetup: true, message }` com status 200, como você pediu.
- **Sucesso:** responde `{ ok: true, postUrl, callId }`.
- **Arquivos temporários:** criei [tregMediaStaging.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/lib/tregMediaStaging.ts) e a rota [media/[file]](file:///home/mclovin/Documentos/radar_clipes_twitch/src/app/api/treg/media/[file]/route.ts), que guardam o vídeo por até 2 horas para o Postiz buscar. Só aceitam nomes gerados pelo próprio servidor.
- **Modal** ([TikTokPublishModal.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/treg/TikTokPublishModal.tsx)): no visual escuro que você descreveu, com preview vertical 9:16, legenda com contador até 2200, chips de hashtag, seletor de privacidade e estados de envio, sucesso, configuração pendente e erro.
- **Editor 9:16** ([VerticalEditorModal.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/dashboard/VerticalEditorModal.tsx)): a gravação agora guarda o vídeo gerado em `exportedBlob`. O botão **Renderizar e Baixar 9:16** baixa exatamente como antes. O novo botão **Enviar para o TikTok** renderiza só se ainda não houver vídeo e depois abre o modal.
- **Cards de clipes** ([ClipsGrid.tsx](file:///home/mclovin/Documentos/radar_clipes_twitch/src/components/dashboard/ClipsGrid.tsx)): cada card ganhou o botão **TikTok**, que abre o modal com o título e o vídeo do clipe já preenchidos.

**Correção extra:** o cliente treg lia o cookie `kick_sid`, mas o nome real é `radar_kick_sid`. Corrigi em [treg.ts](file:///home/mclovin/Documentos/radar_clipes_twitch/src/lib/treg.ts).

**Verificação no servidor de produção:**
- Sem token, a rota responde `needsSetup`, o envio em JSON antigo continua funcionando, nomes de arquivo maliciosos recebem 404 e a Dashboard carrega normalmente.
- No caminho de sucesso, com o treg.to simulado: os três headers chegam corretos (`X-Treg-Meta`, `Max-Cost: 0.15` e `Idempotency-Key`), o vídeo temporário é servido, a privacidade "Amigos" vira `MUTUAL_FOLLOW_FRIENDS` e a resposta traz `postUrl` e `callId`.


---

## Subagente Browser — Auditor de UX e Jornada do Usuário (26/12/2026)
- **Conversation ID:** `9ade1c4c-14ee-489f-8483-292cef26f40e`

### Resposta — Gemini Hydrogen (gemini-4-hydrogen-tiered-high) (2026-12-26T23:40:45Z)

Auditoria concluída e relatório enviado ao agente chamador.


---

