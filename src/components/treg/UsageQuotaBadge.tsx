'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

interface UsageData {
  ok: boolean;
  configured: boolean;
  usedMicro?: number;
  dailyCapMicro?: number;
  percentUsed?: number;
  calls?: number;
  quotaExceeded?: boolean;
}

interface UsageQuotaBadgeProps {
  forceQuotaExceeded?: boolean;
  onClick?: () => void;
}

export function UsageQuotaBadge({ forceQuotaExceeded = false, onClick }: UsageQuotaBadgeProps) {
  const [usage, setUsage] = useState<UsageData | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/treg/usage');
        const json: UsageData = await res.json();
        if (!cancelled) setUsage(json);
      } catch {
        // silent fallback
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const isExceeded = forceQuotaExceeded || Boolean(usage?.quotaExceeded);
  const configured = Boolean(usage?.configured);
  const percent = isExceeded ? 100 : Math.min(100, Math.max(0, usage?.percentUsed ?? 0));

  return (
    <button
      type="button"
      onClick={onClick}
      title={
        isExceeded
          ? 'Limite diário TREG atingido'
          : configured
            ? `TREG IA ativo (${usage?.calls ?? 0} consultas · ${percent}% da cota diária)`
            : 'TREG IA em modo demonstração'
      }
      className={cn(
        'relative flex h-9 w-full items-center justify-between gap-2 overflow-hidden rounded-lg border px-2.5 text-left transition cursor-pointer',
        isExceeded
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          : 'border-white/[0.08] bg-[#121216] text-zinc-200 hover:border-[#9146ff]/40 hover:bg-[#16161c]'
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
            isExceeded
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
              : 'border-[#9146ff]/50 bg-[#9146ff]/15 text-[#bf94ff]'
          )}
        >
          <Sparkles className="h-3 w-3" />
        </span>
        <span className="truncate text-xs font-semibold text-white">TREG</span>
        <span
          className={cn(
            'h-1.5 w-1.5 shrink-0 rounded-full',
            isExceeded
              ? 'bg-amber-400'
              : configured
                ? 'bg-[#00e676]'
                : 'bg-zinc-600'
          )}
        />
      </div>

      <span
        className={cn(
          'shrink-0 font-mono text-[10px] font-medium tabular-nums',
          isExceeded
            ? 'text-amber-300'
            : configured
              ? 'text-zinc-400'
              : 'text-zinc-500'
        )}
      >
        {isExceeded ? 'Limite' : configured ? (percent > 0 ? `${percent}%` : 'Ativo') : 'Off'}
      </span>

      {/* Barra inferior minimalista de 1.5px */}
      {configured && (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-white/[0.04]">
          <span
            style={{ width: `${Math.max(percent, 6)}%` }}
            className={cn(
              'block h-full transition-all',
              isExceeded
                ? 'bg-amber-400'
                : percent > 80
                  ? 'bg-rose-500'
                  : 'bg-gradient-to-r from-[#9146ff] to-[#00e676]'
            )}
          />
        </span>
      )}
    </button>
  );
}
