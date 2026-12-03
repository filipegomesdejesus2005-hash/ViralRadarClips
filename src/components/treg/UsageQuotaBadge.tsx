'use client';

import React, { useEffect, useState } from 'react';
import { Gauge, Sparkles } from 'lucide-react';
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
}

export function UsageQuotaBadge({ forceQuotaExceeded = false }: UsageQuotaBadgeProps) {
  const [usage, setUsage] = useState<UsageData | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/treg/usage');
        const json: UsageData = await res.json();
        if (!cancelled) setUsage(json);
      } catch {
        // graceful degradation: keep badge silent on network failure
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const isExceeded = forceQuotaExceeded || Boolean(usage?.quotaExceeded);
  const percent = isExceeded ? 100 : Math.min(100, Math.max(0, usage?.percentUsed ?? 0));

  return (
    <div
      className={cn(
        'rounded-lg border px-2.5 py-2 text-[11px] transition',
        isExceeded
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          : 'border-white/[0.08] bg-[#121216] text-zinc-300'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
          <Gauge className="h-3.5 w-3.5 text-[#bf94ff]" />
          Cota Diária IA
        </span>
        <span className="font-mono text-[10px] tabular-nums text-zinc-400">
          {usage?.configured ? `${percent}%` : 'Demo'}
        </span>
      </div>

      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
        <div
          style={{ width: `${usage?.configured ? percent : 12}%` }}
          className={cn(
            'h-full rounded-full transition-all',
            isExceeded
              ? 'bg-amber-400'
              : percent > 80
                ? 'bg-rose-500'
                : 'bg-gradient-to-r from-[#9146ff] to-[#00e676]'
          )}
        />
      </div>

      {isExceeded ? (
        <div className="mt-1.5 flex items-center gap-1 text-[10px] font-medium text-amber-300">
          <Sparkles className="h-3 w-3 shrink-0" />
          <span>Limite diário atingido. Faça upgrade para o plano Pro.</span>
        </div>
      ) : (
        <p className="mt-1 text-[10px] text-zinc-500">
          {usage?.configured
            ? `${usage.calls ?? 0} consultas nos últimos 30d`
            : 'Conecte TREG_TOKEN para medir cota real'}
        </p>
      )}
    </div>
  );
}
