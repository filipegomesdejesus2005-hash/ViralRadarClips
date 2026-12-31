---
name: viral-radar-memory
description: >-
  Memória histórica completa do projeto Viral Radar através de todos os modelos utilizados
  (Gemini Carbon, Gemini Hydrogen, Gemini Neon e Claude Opus 5.5), incluindo checkpoints
  de arquitetura, histórico de conversas, decisões de UI/UX, correções de bugs (TikTok, Kick,
  Twitch, FFmpeg, Supabase, Vercel) e guia de restauração em novo computador. Ative esta skill
  sempre que precisar consultar decisões passadas, histórico de evolução ou configurar o ambiente.
---

# Memória Histórica Completa — Viral Radar

Esta skill dá acesso sob demanda a todo o histórico de engenharia e conversas do **Viral Radar** migrado para o repositório Git.

## Arquivos de Memória Disponíveis em `.agents/memory/`

1. **`01_NEW_COMPUTER_SETUP.md`**
   - Guia passo a passo para configurar o projeto em uma máquina recém-formatada ou computador novo: `git clone`, `npm install`, restauração automática das variáveis `.env` criptografadas da Vercel (`npx vercel link` + `npx vercel env pull .env`), reconexão dos plugins `vercel-plugin` e `supabase` no Antigravity e validação com `npm test && npm run build`.
2. **`02_CHECKPOINTS_MULTI_MODEL.md`**
   - Contém todos os **10 Checkpoints completos** gerados ao longo do desenvolvimento (`03/12/2026` até `31/12/2026`), detalhando cada feature entregue, causas-raiz de bugs resolvidos e estado de produção.
3. **`03_CONVERSATION_HISTORY_MAIN.md`**
   - Registro cronológico completo da conversa principal (`2c41c54b-c5df-4dae-8868-2cde0b44c9b6`), com todos os pedidos do usuário, qual modelo respondeu em cada turno (`gemini-4-carbon-medium`, `gemini-4-hydrogen-high`, `gemini-4-neon-medium`, `claude-opus-5-5-medium`) e todas as entregas realizadas.
4. **`04_SECONDARY_CONVERSATIONS_AND_SUBAGENTS.md`**
   - Registro da conversa secundária (`17bd0427-bf66-469c-a568-a4517b12cf21`) e relatório completo do subagente navegador Auditor de UX (`9ade1c4c-14ee-489f-8483-292cef26f40e`).

> **Nota de Segurança:** Todos os arquivos em `.agents/memory/` foram sanitizados automaticamente para substituir chaves secretas, client secrets, senhas de banco e tokens OAuth por `[REDACTED_SECRET]`. Os segredos reais vivem exclusivamente na Vercel (`prj_dNkjY9jqATIl69JRczp5D91jf2UU`) e no arquivo local `.env` (ignorado pelo `.gitignore`).
