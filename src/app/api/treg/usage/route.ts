import { NextRequest, NextResponse } from 'next/server';
import {
  callTregOrgApi,
  isTregConfigured,
  isTregOrgConfigured,
  resolveCustomerIdFromRequest,
  toPublicTregErrorResponse
} from '@/lib/treg';

interface TagUsageRow {
  value?: string;
  tag_value?: string;
  key?: string;
  cost_micro?: number;
  total_micro?: number;
  spend_micro?: number;
  calls?: number;
  daily_cap_micro?: number;
}

interface UsageByTagResponse {
  attributed_micro?: number;
  unattributed_micro?: number;
  total_micro?: number;
  rows?: TagUsageRow[];
  items?: TagUsageRow[];
  tags?: TagUsageRow[];
  by_value?: TagUsageRow[];
}

const DEFAULT_FREE_DAILY_CAP_MICRO = 100_000; // $0.10/day

export async function GET(req: NextRequest) {
  const customerId = resolveCustomerIdFromRequest(req);

  if (!isTregConfigured() || !isTregOrgConfigured()) {
    return NextResponse.json({
      ok: true,
      configured: false,
      customerId,
      usedMicro: 0,
      dailyCapMicro: DEFAULT_FREE_DAILY_CAP_MICRO,
      percentUsed: 0,
      calls: 0,
      quotaExceeded: false,
      reconciliationOk: true,
      message:
        'Configure TREG_TOKEN e TREG_ORG_ID para acompanhar o consumo real por plano.'
    });
  }

  try {
    const res = await callTregOrgApi<UsageByTagResponse>({
      path: '/usage/by-tag?key=customer&days=30',
      method: 'GET',
      customerId,
      feature: 'usage_quota_check'
    });

    const data = res.data || {};
    const attributedMicro = Number(data.attributed_micro ?? 0);
    const unattributedMicro = Number(data.unattributed_micro ?? 0);
    const totalMicro = Number(data.total_micro ?? 0);
    const reconciliationOk = attributedMicro + unattributedMicro === totalMicro;

    if (!reconciliationOk) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          service: 'treg-usage',
          message: 'Usage reconciliation mismatch: attributed_micro + unattributed_micro !== total_micro',
          attributedMicro,
          unattributedMicro,
          totalMicro,
          callId: res.audit.callId
        })
      );
    }

    const rows = data.rows ?? data.items ?? data.tags ?? data.by_value ?? [];
    const userRow = Array.isArray(rows)
      ? rows.find((r) => (r.value ?? r.tag_value ?? r.key) === customerId)
      : undefined;

    const usedMicro = Number(
      userRow?.cost_micro ?? userRow?.total_micro ?? userRow?.spend_micro ?? 0
    );
    const calls = Number(userRow?.calls ?? 0);
    const dailyCapMicro = Number(userRow?.daily_cap_micro ?? DEFAULT_FREE_DAILY_CAP_MICRO);
    const percentUsed =
      dailyCapMicro > 0 ? Math.min(100, Math.round((usedMicro / dailyCapMicro) * 100)) : 0;

    return NextResponse.json({
      ok: true,
      configured: true,
      customerId,
      usedMicro,
      dailyCapMicro,
      percentUsed,
      calls,
      quotaExceeded: dailyCapMicro > 0 && usedMicro >= dailyCapMicro,
      reconciliationOk
    });
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    if (mapped.body.quotaExceeded) {
      return NextResponse.json(mapped.body, { status: mapped.status });
    }
    // Se o token TREG está configurado mas o endpoint de org/usage não está habilitado no plano,
    // mantém o indicador minimalista como Ativo sem erro visual.
    return NextResponse.json({
      ok: true,
      configured: true,
      customerId,
      usedMicro: 0,
      dailyCapMicro: DEFAULT_FREE_DAILY_CAP_MICRO,
      percentUsed: 0,
      calls: 0,
      quotaExceeded: false,
      reconciliationOk: true
    });
  }
}
