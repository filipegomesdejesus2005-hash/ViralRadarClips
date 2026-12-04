'use client';

import React, { useEffect, useState } from 'react';

export function AuthErrorBanner() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const twitchErr = params.get('auth_error');
    const kickErr = params.get('kick_auth_error');

    if (twitchErr === 'not_configured') {
      setMessage(
        'Twitch OAuth ainda não configurado neste ambiente: adicione TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET nas Environment Variables da Vercel e faça um Redeploy.'
      );
    } else if (kickErr === 'not_configured') {
      setMessage(
        'Kick OAuth ainda não configurado neste ambiente: adicione KICK_CLIENT_ID e KICK_CLIENT_SECRET nas Environment Variables da Vercel e faça um Redeploy.'
      );
    } else if (twitchErr || kickErr) {
      const origin = window.location.origin;
      const isKick = Boolean(kickErr);
      const cb = isKick ? `${origin}/auth/kick/callback` : `${origin}/auth/callback`;
      setMessage(
        `Falha ao concluir login na ${isKick ? 'Kick' : 'Twitch'} (${kickErr || twitchErr}). Confira se a Redirect URI "${cb}" está cadastrada no painel de desenvolvedor da ${isKick ? 'Kick' : 'Twitch'}.`
      );
    }

    if (twitchErr || kickErr) {
      params.delete('auth_error');
      params.delete('kick_auth_error');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, []);

  if (!message) return null;

  return (
    <div className="fixed top-4 left-1/2 z-[100] w-[92%] max-w-2xl -translate-x-1/2 rounded-xl border border-amber-500/40 bg-zinc-950/95 px-4 py-3 text-xs sm:text-sm text-amber-200 shadow-2xl backdrop-blur-md flex items-start justify-between gap-3">
      <span>⚠️ {message}</span>
      <button
        type="button"
        onClick={() => setMessage(null)}
        className="shrink-0 rounded px-2 py-0.5 text-xs font-semibold text-zinc-300 hover:bg-white/10"
      >
        Fechar
      </button>
    </div>
  );
}
