'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlink,
  X
} from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';
import { cn } from '@/lib/utils';

interface KickFollowsSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  twitchToken: string | null;
  twitchConnected: boolean;
  webAutoSyncConnected: boolean;
  onSynced: (summaryMessage: string) => Promise<void> | void;
}

type SyncTab = 'browser' | 'twitch' | 'autosync';

export function KickFollowsSyncModal({
  isOpen,
  onClose,
  twitchToken,
  twitchConnected,
  webAutoSyncConnected,
  onSynced
}: KickFollowsSyncModalProps) {
  const [activeTab, setActiveTab] = useState<SyncTab>('browser');
  const [rawPaste, setRawPaste] = useState('');
  const [sessionTokenInput, setSessionTokenInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const bookmarkletRef = useRef<HTMLAnchorElement | null>(null);

  const bookmarkletHref = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const script = `(async()=>{try{if(!location.hostname.includes('kick.com')){alert('Abra kick.com primeiro e clique neste favorito novamente!');return;}const all=[];let c=null;for(let i=0;i<15;i++){const r=await fetch('/api/v2/channels/followed'+(c?'?cursor='+encodeURIComponent(c):''),{credentials:'include',headers:{Accept:'application/json'}});if(!r.ok)throw new Error('Faça login na Kick primeiro (HTTP '+r.status+')');const d=await r.json();const list=d.channels||d.data||(Array.isArray(d)?d:[]);all.push(...list);c=d.nextCursor||d.next_cursor||null;if(!c||!list.length)break;}if(window.opener){window.opener.postMessage({type:'VIRAL_RADAR_KICK_FOLLOWS_SYNC',channels:all},'${origin}');alert('✅ '+all.length+' canais enviados automaticamente para o Viral Radar!');window.close();}else{await navigator.clipboard.writeText(JSON.stringify({channels:all}));alert('✅ '+all.length+' canais copiados! Volte ao Viral Radar e clique em Colar e Sincronizar.');}}catch(e){alert('Erro ao ler seguidos da Kick: '+e.message);}})();`;
    return `javascript:${encodeURIComponent(script)}`;
  }, []);

  // React blocks javascript: URLs in JSX href attributes unless set imperatively via ref
  useEffect(() => {
    if (bookmarkletRef.current && isOpen) {
      bookmarkletRef.current.setAttribute('href', bookmarkletHref);
    }
  }, [bookmarkletHref, isOpen, activeTab]);

  const submitImportedPayload = useCallback(
    async (payload: unknown) => {
      setLoading(true);
      setError(null);
      setSuccess(null);
      try {
        const res = await fetch('/api/kick/follows/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Não foi possível importar os canais.');
        }
        const msg = `✅ ${data.importedCount} canais da Kick sincronizados (${data.addedCount} novos adicionados)!`;
        setSuccess(msg);
        setRawPaste('');
        await onSynced(msg);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao importar canais.');
      } finally {
        setLoading(false);
      }
    },
    [onSynced]
  );

  // Recebe canais automaticamente do Favorito 1-Clique (window.opener.postMessage)
  useEffect(() => {
    if (!isOpen) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'VIRAL_RADAR_KICK_FOLLOWS_SYNC' && Array.isArray(event.data.channels)) {
        void submitImportedPayload({ channels: event.data.channels });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isOpen, submitImportedPayload]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccess(null);
  }, [isOpen]);

  if (!isOpen) return null;

  async function handlePasteFromClipboardAndSync() {
    setError(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setError('A área de transferência está vazia. Copie os dados da aba da Kick ou cole no campo abaixo.');
        return;
      }
      setRawPaste(clipText);
      await submitImportedPayload(clipText);
    } catch {
      setError('Permissão da área de transferência bloqueada pelo navegador. Cole com Ctrl+V no campo abaixo e clique em Sincronizar.');
    }
  }

  async function handleSyncFromTwitch() {
    if (!twitchConnected && !twitchToken) {
      setError('Conecte sua conta da Twitch na barra lateral primeiro.');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (twitchToken && twitchToken !== 'cookie') {
        headers.Authorization = `Bearer ${twitchToken}`;
      }
      const res = await fetch('/api/kick/follows/sync-from-twitch', {
        method: 'POST',
        headers
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao espelhar canais da Twitch.');
      }
      const msg =
        data.matchedCount > 0
          ? `✅ Verificamos ${data.checkedCount} seguidos da Twitch e encontramos ${data.matchedCount} canais na Kick (${data.addedCount} novos adicionados)!`
          : `Verificamos ${data.checkedCount} canais da Twitch, mas nenhum possuía o mesmo user na Kick.`;
      setSuccess(msg);
      await onSynced(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao espelhar canais da Twitch.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveWebSessionToken(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionTokenInput.trim()) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/kick/follows/sync-web-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken: sessionTokenInput.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao validar token da Kick.');
      }
      setSessionTokenInput('');
      const msg = `✅ Auto-Sync ativado! ${data.syncedCount} canais seguidos sincronizados automaticamente.`;
      setSuccess(msg);
      await onSynced(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ativar Auto-Sync.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDisconnectWebToken() {
    setLoading(true);
    setError(null);
    try {
      await fetch('/api/kick/follows/sync-web-token', { method: 'DELETE' });
      setSuccess('Auto-Sync contínuo desconectado (seus canais importados foram mantidos).');
      await onSynced('Auto-Sync da Kick desconectado.');
    } catch {
      setError('Erro ao desconectar Auto-Sync.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121216] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00e676]/30 bg-[#00e676]/15 text-[#53fc18]">
              <SiKick className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-white">
                Sincronizar Quem Você Já Segue na Kick
              </h3>
              <p className="text-xs text-zinc-400">
                Importe todos os seus streamers seguidos de uma vez e salve na sua conta
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto p-5">
          {/* Why notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-xs text-zinc-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#53fc18]" />
            <p className="leading-relaxed">
              A API pública oficial de desenvolvedores da Kick (<code className="font-mono text-zinc-200">v1</code>) ainda não libera a lista de <em>seguidos</em> apenas pelo login OAuth. Use qualquer opção abaixo uma única vez — seus canais ficam <strong>salvos permanentemente</strong> na sua conta!
            </p>
          </div>

          {/* Method Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('browser');
                setError(null);
              }}
              className={cn(
                'rounded-lg py-2 px-2 text-xs font-semibold transition cursor-pointer',
                activeTab === 'browser'
                  ? 'bg-[#00e676]/15 text-[#53fc18] border border-[#00e676]/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              ⚡ Direto da Kick
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('twitch');
                setError(null);
              }}
              className={cn(
                'rounded-lg py-2 px-2 text-xs font-semibold transition cursor-pointer',
                activeTab === 'twitch'
                  ? 'bg-[#9146ff]/20 text-[#d8b4fe] border border-[#9146ff]/35'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              🟣 Espelhar Twitch
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('autosync');
                setError(null);
              }}
              className={cn(
                'rounded-lg py-2 px-2 text-xs font-semibold transition cursor-pointer',
                activeTab === 'autosync'
                  ? 'bg-zinc-800 text-white border border-white/15'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              🔄 Auto-Sync Live
            </button>
          </div>

          {/* Feedback */}
          {success && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{success}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: DIRETO DA KICK (2 CLIQUES OU BOOKMARKLET) */}
          {activeTab === 'browser' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#00e676]/25 bg-[#00e676]/[0.05] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#53fc18]">
                    Modo Rápido em 2 Cliques (Sem extensões)
                  </h4>
                  <span className="rounded-full bg-[#00e676]/20 px-2 py-0.5 text-[10px] font-semibold text-[#53fc18]">
                    Recomendado
                  </span>
                </div>

                <ol className="space-y-2 text-xs text-zinc-300 list-decimal list-inside">
                  <li>
                    Clique abaixo para abrir sua lista oficial da Kick no navegador (estando logado em{' '}
                    <span className="text-white font-medium">kick.com</span>) e copie tudo (<kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+A</kbd> depois <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+C</kbd>):
                  </li>
                  <li>
                    Volte aqui e clique em <strong>Colar e Sincronizar Automaticamente</strong>!
                  </li>
                </ol>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      window.open(
                        'https://kick.com/api/v2/channels/followed',
                        'kick_follows_popup',
                        'width=720,height=640'
                      );
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-white hover:border-[#00e676]/50 hover:bg-zinc-800 transition cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#53fc18]" />
                    1. Abrir Meus Seguidos na Kick
                  </button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handlePasteFromClipboardAndSync}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00e676] to-[#00c853] px-3.5 py-2.5 text-xs font-extrabold text-[#041f0e] hover:brightness-105 transition disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ClipboardPaste className="h-3.5 w-3.5" />
                    )}
                    2. Colar e Sincronizar Agora
                  </button>
                </div>
              </div>

              {/* Bookmarklet 1-Click para quem segue +50 canais (pagina tudo sozinho) */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0f] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Bookmark className="h-3.5 w-3.5 text-[#53fc18]" />
                    Segue muitos canais? Use o Favorito de 1-Clique (pagina tudo sozinho):
                  </div>
                  <a
                    ref={bookmarkletRef}
                    href="#sync-kick-bookmarklet"
                    onClick={(e) => {
                      e.preventDefault();
                      alert(
                        'Arraste este botão verde para a barra de favoritos do seu navegador! Depois, abra kick.com e clique nele.'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#00e676]/40 bg-[#00e676]/15 px-2.5 py-1 text-[11px] font-bold text-[#53fc18] hover:bg-[#00e676]/25 cursor-grab"
                    title="Arraste para sua barra de favoritos"
                  >
                    ⚡ Sync Kick → Radar
                  </a>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Arraste o botão <strong>⚡ Sync Kick → Radar</strong> para sua barra de favoritos, clique em{' '}
                  <button
                    type="button"
                    onClick={() => window.open('https://kick.com', 'kick_sync_win')}
                    className="underline text-[#53fc18] hover:text-emerald-300 cursor-pointer"
                  >
                    abrir kick.com
                  </button>{' '}
                  e clique no favorito — todos os canais aparecem aqui instantaneamente!
                </p>
              </div>

              {/* Fallback manual paste box (aceita JSON da Kick OU lista de links/nomes) */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-400">
                  Ou cole manualmente abaixo (JSON da Kick, links <code className="font-mono">kick.com/canal</code> ou lista de nomes):
                </label>
                <textarea
                  rows={3}
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder='Cole aqui o conteúdo copiado de kick.com/api/v2/channels/followed ou vários nomes (ex.: gaules, coringa, paulinhooloko)...'
                  className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#09090b] p-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 outline-none focus:border-[#00e676]/50"
                />
                {rawPaste.trim() && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => submitImportedPayload(rawPaste)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00e676] py-2 text-xs font-bold text-[#041f0e] hover:brightness-105 transition disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Importar Canais Colados
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ESPELHAR DA TWITCH */}
          {activeTab === 'twitch' && (
            <div className="rounded-xl border border-[#9146ff]/25 bg-[#9146ff]/[0.06] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <SiTwitch className="h-4 w-4 text-[#9146ff]" />
                Encontrar na Kick os mesmos streamers que você segue na Twitch
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                O Viral Radar verifica automaticamente toda a sua lista de seguidos da Twitch na API Oficial da Kick e adiciona de uma só vez todos os criadores que também possuem canal na Kick.
              </p>

              {twitchConnected ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSyncFromTwitch}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9146ff] to-[#6d28d9] py-2.5 text-xs font-bold text-white shadow-[0_6px_20px_rgba(145,70,255,0.35)] hover:brightness-110 transition disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verificando canais na Kick...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Sincronizar Seguidos da Twitch → Kick
                    </>
                  )}
                </button>
              ) : (
                <a
                  href="/auth/twitch"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#9146ff]/40 bg-[#9146ff]/20 py-2.5 text-xs font-semibold text-[#e9d5ff] hover:bg-[#9146ff]/30 transition"
                >
                  <SiTwitch className="h-4 w-4" />
                  Conectar Twitch Primeiro
                </a>
              )}
            </div>
          )}

          {/* TAB 3: AUTO-SYNC CONTÍNUO COM SESSION_TOKEN */}
          {activeTab === 'autosync' && (
            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0b0b0f] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-white">
                    Auto-Sync Contínuo em Segundo Plano
                  </h4>
                  <p className="mt-1 text-xs text-zinc-400">
                    Vincule o cookie <code className="font-mono text-zinc-200">session_token</code> da sua sessão web em <code className="font-mono text-zinc-200">kick.com</code> para o servidor buscar automaticamente novos canais seguidos a cada abertura do painel.
                  </p>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold',
                    webAutoSyncConnected
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400'
                  )}
                >
                  {webAutoSyncConnected ? 'Ativo' : 'Inativo'}
                </span>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-[11px] text-emerald-200/90">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  Armazenado com criptografia AES-256-GCM exclusivamente no servidor local (nunca exposto no navegador).
                </span>
              </div>

              <form onSubmit={handleSaveWebSessionToken} className="space-y-2.5">
                <input
                  type="password"
                  value={sessionTokenInput}
                  onChange={(e) => setSessionTokenInput(e.target.value)}
                  placeholder="Cole o valor do cookie session_token de kick.com (F12 → Application → Cookies)"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#121216] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#00e676]/50"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={loading || !sessionTokenInput.trim()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#00e676] py-2 text-xs font-bold text-[#041f0e] hover:brightness-105 transition disabled:opacity-40 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {webAutoSyncConnected ? 'Atualizar Token e Sincronizar' : 'Ativar Auto-Sync'}
                  </button>

                  {webAutoSyncConnected && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleDisconnectWebToken}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Desativar
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
