import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  callTregOrgApi,
  isTregConfigured,
  isTregOrgConfigured,
  sanitizeTregTag,
  toPublicTregErrorResponse
} from '@/lib/treg';

const PLAN_CAPS_MICRO: Record<string, number> = {
  free: 100_000, // $0.10/dia
  pro: 2_000_000, // $2.00/dia
  enterprise: 10_000_000 // $10.00/dia
};

function verifyAdminSecret(req: NextRequest): boolean {
  const expected = process.env.ADMIN_SECRET?.trim();
  if (!expected || expected === 'sua_chave_admin_interna') {
    return false;
  }

  const headerSecret = req.headers.get('x-admin-secret')?.trim();
  const authHeader = req.headers.get('authorization')?.trim();
  const bearerSecret = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = headerSecret || bearerSecret;

  if (!provided || provided.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export async function POST(req: NextRequest) {
  if (!verifyAdminSecret(req)) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'UNAUTHORIZED',
        error: 'Acesso administrativo negado. Forneça ADMIN_SECRET válido.'
      },
      { status: 401 }
    );
  }

  if (!isTregConfigured() || !isTregOrgConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        errorCode: 'TREG_NOT_CONFIGURED',
        error: 'Configure TREG_TOKEN e TREG_ORG_ID no servidor para gerenciar tetos de orçamento.'
      },
      { status: 503 }
    );
  }

  let body: {
    customerId?: string;
    plan?: string;
    dailyCapMicro?: number;
  };

  try {
    body = (await req.json()) as {
      customerId?: string;
      plan?: string;
      dailyCapMicro?: number;
    };
  } catch {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_INPUT', error: 'Payload JSON inválido.' },
      { status: 400 }
    );
  }

  const rawCustomerId = String(body.customerId || '').trim();
  if (!rawCustomerId) {
    return NextResponse.json(
      { ok: false, errorCode: 'INVALID_INPUT', error: 'Informe customerId.' },
      { status: 400 }
    );
  }

  const safeCustomerId = sanitizeTregTag(rawCustomerId);
  const planKey = String(body.plan || '').toLowerCase();
  const dailyCapMicro =
    typeof body.dailyCapMicro === 'number' && Number.isFinite(body.dailyCapMicro) && body.dailyCapMicro > 0
      ? Math.round(body.dailyCapMicro)
      : PLAN_CAPS_MICRO[planKey];

  if (!dailyCapMicro) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: 'INVALID_INPUT',
        error: 'Informe dailyCapMicro (> 0) ou plan ("free", "pro", "enterprise").'
      },
      { status: 400 }
    );
  }

  try {
    const res = await callTregOrgApi({
      path: `/budgets/customer/${encodeURIComponent(safeCustomerId)}`,
      method: 'PUT',
      body: { daily_cap_micro: dailyCapMicro },
      customerId: safeCustomerId,
      feature: 'admin_budget_update'
    });

    return NextResponse.json({
      ok: true,
      customerId: safeCustomerId,
      plan: planKey || 'custom',
      dailyCapMicro,
      callId: res.audit.callId,
      result: res.data
    });
  } catch (err) {
    const mapped = toPublicTregErrorResponse(err);
    return NextResponse.json(mapped.body, { status: mapped.status });
  }
}
