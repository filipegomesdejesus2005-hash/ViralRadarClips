# Guia Rápido de Migração para o Computador Novo — Viral Radar

Este guia restaura **100% do projeto, variáveis secretas de produção, banco Supabase, plugins e memória dos modelos de IA** no seu computador novo em menos de 3 minutos.

---

## 1. Clonar o Repositório e Instalar Dependências

```bash
git clone git@github.com:filipegomesdejesus2005-hash/ViralRadarClips.git
# (ou via HTTPS: git clone https://github.com/filipegomesdejesus2005-hash/ViralRadarClips.git)

cd ViralRadarClips
npm install
```

---

## 2. Restaurar Todas as Variáveis Secretas (`.env`) em 1 Comando pela Vercel

Por segurança, chaves secretas (`CLIENT_SECRET`, `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN`) nunca ficam expostas em texto aberto no GitHub — todas elas já estão salvas e criptografadas no seu projeto da **Vercel** (`prj_dNkjY9jqATIl69JRczp5D91jf2UU`).

No computador novo, rode:

```bash
npx vercel login
npx vercel link --project viralradarclips
npx vercel env pull .env --environment=production
```

Depois de baixar o `.env`, ajuste apenas as 3 URLs locais caso for rodar em `localhost:3000` (em produção na Vercel elas já apontam para `https://viralradarclips.vercel.app`):

```env
PORT=3000
NEXT_PUBLIC_BASE_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
PUBLIC_BASE_URL=http://localhost:3000
REDIRECT_URI=http://localhost:3000/auth/callback
KICK_REDIRECT_URI=http://localhost:3000/auth/kick/callback
```

### Lista de Variáveis Configuradas no Projeto
- **App / Sessão / Cron:** `PORT`, `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_APP_URL`, `PUBLIC_BASE_URL`, `SESSION_SECRET`, `INTEGRATIONS_ENCRYPTION_KEY`, `CRON_SECRET`
- **Banco Supabase & Blob:** `DATABASE_URL`, `DATABASE_URL_POOLED`, `BLOB_READ_WRITE_TOKEN` (Supabase Project Ref: `vjsncstteytelkasawoj`)
- **Twitch OAuth:** `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `REDIRECT_URI`
- **Kick OAuth 2.1 + PKCE:** `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET`, `KICK_REDIRECT_URI`
- **TikTok Content Posting v2 + Display API v2:** `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI` (`https://viralradarclips.vercel.app/api/auth/tiktok/callback`), `TIKTOK_ENABLE_DISPLAY_SCOPES=true`
- **YouTube / Meta (preparados para futuro desbloqueio de "Em breve"):** `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`, `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`
- **Opcional (Cloud Whisper Turbo para Legendas IA ultra-rápidas no servidor):** `GROQ_API_KEY` ou `OPENAI_API_KEY` *(sem elas, o Estúdio 9:16 usa automaticamente o motor Whisper Neural gratuito no navegador)*.

---

## 3. Como a Memória do Gemini Carbon & Outros Modelos Funciona Automaticamente no Novo PC

Você **não precisa copiar pastas ocultas manualmente**:
1. Ao abrir a pasta `ViralRadarClips` no **Antigravity** (ou Gemini CLI / Claude Code / Cursor) no computador novo:
   - Os arquivos **[AGENTS.md](../../AGENTS.md)**, **[GEMINI.md](../../GEMINI.md)** e **[CLAUDE.md](../../CLAUDE.md)** na raiz do projeto são **carregados automaticamente na memória ativa** de qualquer modelo que você selecionar (Gemini Carbon, Gemini Hydrogen, Gemini Neon, Claude Opus, etc.).
   - A skill local **[.agents/skills/viral-radar-memory/SKILL.md](../skills/viral-radar-memory/SKILL.md)** é descoberta automaticamente pelo Antigravity.
   - Todo o histórico dos 107 turnos, decisões e 10 checkpoints de todos os modelos está em `.agents/memory/02_CHECKPOINTS_MULTI_MODEL.md`, `03_CONVERSATION_HISTORY_MAIN.md` e `04_SECONDARY_CONVERSATIONS_AND_SUBAGENTS.md`.
2. **Plugins recomendados no Antigravity (instalar pelo Plugins Manager no PC novo):**
   - **Vercel** (`vercel-plugin`) — conectado à equipe `team_fV3y6OtPeKCkW2ctohiwp6jh`
   - **Supabase** (`supabase`) — conectado ao projeto `vjsncstteytelkasawoj`

---

## 4. Validar e Rodar Localmente

```bash
# Rodar os 24 testes automatizados de integração + FFmpeg
npm test

# Testar o build completo de produção
npm run build

# Iniciar o servidor local em http://localhost:3000
npm run dev
```
