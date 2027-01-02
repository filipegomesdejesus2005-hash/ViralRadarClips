'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, LogOut, RefreshCw } from 'lucide-react';
import { SiKick, SiTwitch } from 'react-icons/si';

type LoginProvider = 'twitch' | 'kick';

interface ActiveSessionInfo {
  authenticated: boolean;
  provider: string | null;
  username: string | null;
  kickAuthenticated: boolean;
  twitchAuthenticated: boolean;
}

interface OAuthLoginContextValue {
  startOAuthLogin: (
    provider: LoginProvider,
    e?: React.MouseEvent<HTMLAnchorElement>
  ) => void;
  getAuthHref: (provider: LoginProvider) => string;
  activeSession: ActiveSessionInfo | null;
  logoutOnLanding: () => Promise<void>;
}

const OAuthLoginContext = createContext<OAuthLoginContextValue>({
  startOAuthLogin: () => {},
  getAuthHref: (p) => (p === 'kick' ? '/auth/kick' : '/auth/twitch?force_verify=1'),
  activeSession: null,
  logoutOnLanding: async () => {}
});

export function useOAuthLogin() {
  return useContext(OAuthLoginContext);
}

export function OAuthLoginProvider({ children }: { children: React.ReactNode }) {
  const [activeProvider, setActiveProvider] = useState<LoginProvider | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [activeSession, setActiveSession] = useState<ActiveSessionInfo | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const cancelledRef = useRef(false);

  const getAuthHref = useCallback((provider: LoginProvider) => {
    return provider === 'kick' ? '/auth/kick' : '/auth/twitch?force_verify=1';
  }, []);

  const getPopupHref = useCallback((provider: LoginProvider) => {
    return provider === 'kick'
      ? '/auth/kick?popup=1'
      : '/auth/twitch?popup=1&force_verify=1';
  }, []);

  const refreshSessionStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setActiveSession({
        authenticated: Boolean(data.authenticated),
        provider: data.provider || null,
        username: data.quickUser || null,
        kickAuthenticated: Boolean(data.kickAuthenticated),
        twitchAuthenticated: Boolean(data.twitchAuthenticated)
      });
    } catch {
      // ignore offline/network errors
    }
  }, []);

  useEffect(() => {
    void refreshSessionStatus();
  }, [refreshSessionStatus]);

  const closePopupSafely = useCallback(() => {
    try {
      if (popupRef.current && !popupRef.current.closed) {
        popupRef.current.close();
      }
    } catch {
      // ignore COOP access error
    }
    popupRef.current = null;
  }, []);

  const cancelAndReturnToLogin = useCallback(() => {
    cancelledRef.current = true;
    closePopupSafely();
    setActiveProvider(null);
    setPopupBlocked(false);
  }, [closePopupSafely]);

  const handleOAuthCompletePayload = useCallback(
    (payload: unknown) => {
      if (cancelledRef.current) return;
      if (!payload || typeof payload !== 'object') return;
      const data = payload as { type?: string; redirectTo?: string };
      if (data.type !== 'viral_radar_oauth_result' || typeof data.redirectTo !== 'string') {
        return;
      }
      if (!data.redirectTo.startsWith('/')) return;
      closePopupSafely();
      setActiveProvider(null);
      setPopupBlocked(false);
      window.location.href = data.redirectTo;
    },
    [closePopupSafely]
  );

  useEffect(() => {
    if (!activeProvider) return;

    function onWindowMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      handleOAuthCompletePayload(event.data);
    }

    function onStorageEvent(event: StorageEvent) {
      if (event.key !== 'vr_oauth_complete' || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue);
        localStorage.removeItem('vr_oauth_complete');
        handleOAuthCompletePayload(parsed);
      } catch {
        // ignore invalid json
      }
    }

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('viral_radar_oauth');
        channel.onmessage = (ev) => handleOAuthCompletePayload(ev.data);
      }
    } catch {
      channel = null;
    }

    window.addEventListener('message', onWindowMessage);
    window.addEventListener('storage', onStorageEvent);

    // Fallback: verifica periodicamente caso o usuário tenha concluído o login e o navegador tenha bloqueado canais cross-window
    const pollTimer = window.setInterval(async () => {
      if (cancelledRef.current) return;
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (!res.ok) return;
        const status = await res.json();
        const connectedNow =
          activeProvider === 'kick'
            ? Boolean(status.kickAuthenticated)
            : Boolean(status.twitchAuthenticated);
        if (connectedNow && !activeSession?.authenticated) {
          closePopupSafely();
          setActiveProvider(null);
          window.location.href =
            activeProvider === 'kick'
              ? '/clipes?kick_connected=1'
              : '/clipes?twitch_connected=1';
        }
      } catch {
        // ignore
      }
    }, 1800);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        cancelAndReturnToLogin();
      }
    }
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('message', onWindowMessage);
      window.removeEventListener('storage', onStorageEvent);
      window.removeEventListener('keydown', onKeyDown);
      window.clearInterval(pollTimer);
      try {
        channel?.close();
      } catch {
        // ignore
      }
    };
  }, [
    activeProvider,
    activeSession?.authenticated,
    cancelAndReturnToLogin,
    closePopupSafely,
    handleOAuthCompletePayload
  ]);

  const openCenteredOAuthPopup = useCallback(
    (provider: LoginProvider) => {
      cancelledRef.current = false;
      setPopupBlocked(false);
      try {
        localStorage.removeItem('vr_oauth_complete');
      } catch {
        // ignore
      }

      const width = 520;
      const height = 700;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const features = `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;

      closePopupSafely();
      const win = window.open(getPopupHref(provider), 'viral_radar_oauth_popup', features);
      if (!win) {
        setPopupBlocked(true);
      } else {
        popupRef.current = win;
        try {
          win.focus();
        } catch {
          // ignore
        }
      }
      setActiveProvider(provider);
    },
    [closePopupSafely, getPopupHref]
  );

  const startOAuthLogin = useCallback(
    (provider: LoginProvider, e?: React.MouseEvent<HTMLAnchorElement>) => {
      if (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
      }
      openCenteredOAuthPopup(provider);
    },
    [openCenteredOAuthPopup]
  );

  const logoutOnLanding = useCallback(async () => {
    setLoggingOut(true);
    try {
      localStorage.removeItem('twitch_user_token');
      await fetch('/api/auth/logout', { method: 'POST' });
      setActiveSession({
        authenticated: false,
        provider: null,
        username: null,
        kickAuthenticated: false,
        twitchAuthenticated: false
      });
    } catch {
      // ignore
    } finally {
      setLoggingOut(false);
    }
  }, []);

  return (
    <OAuthLoginContext.Provider
      value={{
        startOAuthLogin,
        getAuthHref,
        activeSession,
        logoutOnLanding
      }}
    >
      {activeSession?.authenticated && (
        <div className="relative z-50 border-b border-emerald-400/20 bg-[#0A1311]/95 px-4 py-2 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#D4DDD9]">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              <span>
                Sessão conectada
                {activeSession.username ? (
                  <>
                    {' '}
                    como <strong className="font-semibold text-white">{activeSession.username}</strong>
                  </>
                ) : null}{' '}
                ({activeSession.twitchAuthenticated && activeSession.kickAuthenticated
                  ? 'Twitch + Kick'
                  : activeSession.kickAuthenticated
                    ? 'Kick'
                    : 'Twitch'})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/clipes"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-medium text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white"
              >
                Voltar aos Clipes
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void logoutOnLanding()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E1514] px-3 py-1 font-medium text-[#94A39F] transition hover:border-white/20 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                {loggingOut ? 'Saindo...' : 'Sair / Trocar conta'}
              </button>
            </div>
          </div>
        </div>
      )}

      {children}

      {activeProvider && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="oauth-login-modal-title"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 px-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0B1110]/95 p-6 text-[#F4F7F6] shadow-[0_24px_80px_-16px_rgba(0,0,0,0.95)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={
                    activeProvider === 'kick'
                      ? 'flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-[#53FC18]'
                      : 'flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-300'
                  }
                >
                  {activeProvider === 'kick' ? (
                    <SiKick className="h-4.5 w-4.5" />
                  ) : (
                    <SiTwitch className="h-4.5 w-4.5" />
                  )}
                </span>
                <div>
                  <h2
                    id="oauth-login-modal-title"
                    className="text-base font-semibold tracking-tight text-white"
                  >
                    Entrando com {activeProvider === 'kick' ? 'Kick' : 'Twitch'}
                  </h2>
                  <p className="text-xs text-[#94A39F]">
                    Conclua a autorização na janela da{' '}
                    {activeProvider === 'kick' ? 'Kick' : 'Twitch'}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/[0.06] bg-[#080D0C] p-3.5 text-xs leading-relaxed text-[#94A39F]">
              {popupBlocked ? (
                <p className="text-amber-200">
                  Seu navegador bloqueou a janela pop-up de login. Você pode continuar nesta mesma
                  aba ou voltar para a tela de login do Viral Radar abaixo.
                </p>
              ) : (
                <p>
                  Assim que você autorizar sua conta na{' '}
                  <strong className="font-medium text-white">
                    {activeProvider === 'kick' ? 'Kick' : 'Twitch'}
                  </strong>
                  , seu painel do Viral Radar abrirá automaticamente aqui. Se desistir ou quiser
                  escolher outra plataforma, clique em voltar abaixo.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={cancelAndReturnToLogin}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/25 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar para a tela de login no Viral Radar
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openCenteredOAuthPopup(activeProvider)}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1514] px-3 py-2 text-xs font-medium text-[#D4DDD9] transition hover:bg-[#141E1C] hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reabrir janela
                </button>

                <a
                  href={getAuthHref(activeProvider)}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1514] px-3 py-2 text-xs font-medium text-[#D4DDD9] transition hover:bg-[#141E1C] hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir nesta aba
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </OAuthLoginContext.Provider>
  );
}
