import crypto from 'crypto';
import type { NextRequest } from 'next/server';

const TREG_BASE_URL = 'https://treg.to';
const META_SAFE_REGEX = /[^a-zA-Z0-9._:-]/g;
const EMAIL_LIKE_REGEX = /@/;

export type TregErrorCode =
  | 'TREG_NOT_CONFIGURED'
  | 'QUOTA_EXCEEDED'
  | 'SERVICE_UNAVAILABLE'
  | 'UPSTREAM_ERROR'
  | 'TREG_GATEWAY_ERROR'
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED';

export interface TregAuditMeta {
  callId: string | null;
  costMicro: number;
  servedBy: string | null;
  isGatewayError: boolean;
  endpoint: string;
  feature: string;
  customerId: string;
  status: number;
}

export class TregClientError extends Error {
  public readonly code: TregErrorCode;
  public readonly httpStatus: number;
  public readonly isGatewayError: boolean;
  public readonly callId: string | null;
  public readonly costMicro: number;

  constructor(options: {
    code: TregErrorCode;
    message: string;
    httpStatus?: number;
    isGatewayError?: boolean;
    callId?: string | null;
    costMicro?: number;
  }) {
    super(options.message);
    this.name = 'TregClientError';
    this.code = options.code;
    this.httpStatus = options.httpStatus ?? 500;
    this.isGatewayError = options.isGatewayError ?? false;
    this.callId = options.callId ?? null;
    this.costMicro = options.costMicro ?? 0;
  }
}

export interface TregCallOptions {
  endpointId: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  customerId: string;
  feature: string;
  maxCost?: string;
  idempotencyKey?: string;
  timeoutMs?: number;
}

export interface TregCallResult<T = unknown> {
  data: T;
  audit: TregAuditMeta;
}

export function isTregConfigured(): boolean {
  const token = process.env.TREG_TOKEN?.trim();
  return Boolean(token && token !== 'trg_live_seu_token_aqui');
}

export function resolveTregOrgId(): string {
  const explicit = process.env.TREG_ORG_ID?.trim();
  if (explicit && explicit !== 'seu_org_id_aqui') {
    return explicit;
  }
  const token = process.env.TREG_TOKEN?.trim();
  if (token && token.includes('.')) {
    try {
      const payloadSegment = token.split('.')[0];
      const parsed = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8')) as {
        org?: string;
      };
      if (typeof parsed.org === 'string' && parsed.org.trim()) {
        return parsed.org.trim();
      }
    } catch {
      // ignore non-JWT tokens
    }
  }
  return '';
}

export function isTregOrgConfigured(): boolean {
  return Boolean(resolveTregOrgId());
}

/**
 * Sanitizes tag values for `X-Treg-Meta`.
 * Allows strictly `[a-zA-Z0-9._-:]`, max 128 chars, and hashes email-like strings
 * to prevent 422 validation errors from treg.to.
 */
export function sanitizeTregTag(raw: string, fallback = 'anon_session'): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;

  if (EMAIL_LIKE_REGEX.test(trimmed)) {
    const hash = crypto.createHash('sha256').update(trimmed.toLowerCase()).digest('hex').slice(0, 24);
    return `usr_${hash}`;
  }

  const cleaned = trimmed.replace(META_SAFE_REGEX, '_').replace(/_+/g, '_').slice(0, 128);
  return cleaned || fallback;
}

export function buildTregMetaHeader(customerId: string, feature: string): string {
  const safeCustomer = sanitizeTregTag(customerId, 'usr_guest');
  const safeFeature = sanitizeTregTag(feature, 'general');
  return `customer=${safeCustomer}, feature=${safeFeature}`;
}

/**
 * Extracts a stable, sanitized customer ID from the existing Viral Radar session cookies
 * (`radar_app_sid`, `kick_sid`) or creates a deterministic fallback from request context.
 */
export function resolveCustomerIdFromRequest(req: NextRequest): string {
  const appCookie = req.cookies.get('radar_app_sid')?.value;
  if (appCookie) {
    const payloadPart = appCookie.split('.')[0];
    if (payloadPart) {
      try {
        const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as {
          provider?: string;
          username?: string;
          userId?: string | number;
        };
        if (decoded.userId) {
          return sanitizeTregTag(`${decoded.provider || 'app'}:${decoded.userId}`);
        }
        if (decoded.username) {
          return sanitizeTregTag(`${decoded.provider || 'quick'}:${decoded.username}`);
        }
        if (decoded.provider) {
          const sigPart = appCookie.split('.')[1]?.slice(0, 12) || 'session';
          return sanitizeTregTag(`${decoded.provider}:${sigPart}`);
        }
      } catch {
        // fallback below
      }
    }
  }

  const kickSid = req.cookies.get('radar_kick_sid')?.value || req.cookies.get('kick_sid')?.value;
  if (kickSid) {
    const sidCore = kickSid.split('.')[0] || kickSid;
    return sanitizeTregTag(`kick:${sidCore.slice(0, 32)}`);
  }

  const forwarded = req.headers.get('x-forwarded-for') || req.headers.get('user-agent') || 'local';
  const digest = crypto.createHash('sha256').update(forwarded).digest('hex').slice(0, 16);
  return sanitizeTregTag(`guest:${digest}`);
}

/**
 * Customer tag for publish calls: per-session ID when a session exists (keeps the per-user
 * quota/budget working), otherwise the generic `viral_radar_user` tag.
 */
export function resolvePublishCustomerId(req: NextRequest): string {
  const hasSession = Boolean(
    req.cookies.get('radar_app_sid')?.value ||
      req.cookies.get('radar_kick_sid')?.value ||
      req.cookies.get('kick_sid')?.value
  );
  return hasSession ? resolveCustomerIdFromRequest(req) : 'viral_radar_user';
}

function logTregAudit(audit: TregAuditMeta, extra?: Record<string, unknown>) {
  const entry = {
    level: audit.status >= 400 ? 'warn' : 'info',
    service: 'treg-client',
    timestamp: new Date().toISOString(),
    callId: audit.callId,
    costMicro: audit.costMicro,
    servedBy: audit.servedBy,
    endpoint: audit.endpoint,
    feature: audit.feature,
    customerId: audit.customerId,
    status: audit.status,
    isGatewayError: audit.isGatewayError,
    ...extra
  };
  console.log(JSON.stringify(entry));
}

function extractErrorCodeString(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.code,
    obj.error,
    (obj.error as Record<string, unknown> | undefined)?.code,
    obj.reason,
    obj.message
  ];
  return candidates
    .filter((v): v is string => typeof v === 'string')
    .join(' ')
    .toLowerCase();
}

function mapHttpError(
  status: number,
  isGatewayError: boolean,
  payload: unknown,
  callId: string | null,
  costMicro: number
): TregClientError {
  const codeText = extractErrorCodeString(payload);

  // Per-user quota cap -> expose typed QUOTA_EXCEEDED to UI
  if (status === 429 && codeText.includes('tag_spend_cap_reached')) {
    return new TregClientError({
      code: 'QUOTA_EXCEEDED',
      message: 'Você atingiu o limite diário de uso do seu plano. Faça upgrade para continuar.',
      httpStatus: 429,
      isGatewayError,
      callId,
      costMicro
    });
  }

  // Never leak master account balance / platform daily cap to end users
  if (
    status === 402 ||
    codeText.includes('insufficient_balance') ||
    (status === 429 && codeText.includes('platform_daily_cap_reached'))
  ) {
    return new TregClientError({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Este recurso está temporariamente indisponível. Tente novamente mais tarde.',
      httpStatus: 503,
      isGatewayError,
      callId,
      costMicro
    });
  }

  if (status === 401 || status === 403) {
    return new TregClientError({
      code: 'TREG_NOT_CONFIGURED',
      message: 'A integração treg.to não está autenticada no servidor. Verifique TREG_TOKEN.',
      httpStatus: 503,
      isGatewayError,
      callId,
      costMicro
    });
  }

  if (isGatewayError) {
    return new TregClientError({
      code: 'TREG_GATEWAY_ERROR',
      message: 'Não foi possível concluir a chamada no gateway treg.to no momento.',
      httpStatus: status >= 400 && status < 600 ? status : 502,
      isGatewayError: true,
      callId,
      costMicro
    });
  }

  return new TregClientError({
    code: 'UPSTREAM_ERROR',
    message: 'O provedor externo retornou um erro ao processar os dados solicitados.',
    httpStatus: status >= 400 && status < 600 ? status : 502,
    isGatewayError: false,
    callId,
    costMicro
  });
}

async function parseResponseBody(res: Response): Promise<unknown> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json().catch(() => null);
  }
  const text = await res.text().catch(() => '');
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
}

export async function callTregEndpoint<T = unknown>(
  options: TregCallOptions
): Promise<TregCallResult<T>> {
  const token = process.env.TREG_TOKEN?.trim();
  if (!token || token === 'trg_live_seu_token_aqui') {
    throw new TregClientError({
      code: 'TREG_NOT_CONFIGURED',
      message:
        'Integração treg.to ainda não configurada no servidor (defina TREG_TOKEN no ambiente).',
      httpStatus: 503,
      isGatewayError: false
    });
  }

  const method = options.method || 'GET';
  const url = new URL(`${TREG_BASE_URL}/call/${encodeURIComponent(options.endpointId)}`);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    'X-Treg-Token': token,
    'X-Treg-Meta': buildTregMetaHeader(options.customerId, options.feature),
    'X-Treg-Route-Max-Cost': options.maxCost || (method === 'GET' ? '0.05' : '0.05'),
    Accept: 'application/json'
  };

  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let bodyStr: string | undefined;
  if (options.body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 25000);

  try {
    const res = await fetch(url.toString(), {
      method,
      headers,
      body: bodyStr,
      cache: 'no-store',
      signal: controller.signal
    });

    const callId = res.headers.get('x-treg-call-id');
    const costMicro = Number(res.headers.get('x-treg-cost-micro') || 0);
    const servedBy = res.headers.get('x-treg-served-by');
    const isGatewayError = res.headers.get('x-treg-error') === '1';

    const payload = await parseResponseBody(res);

    const audit: TregAuditMeta = {
      callId,
      costMicro: Number.isFinite(costMicro) ? costMicro : 0,
      servedBy,
      isGatewayError,
      endpoint: options.endpointId,
      feature: options.feature,
      customerId: sanitizeTregTag(options.customerId),
      status: res.status
    };

    logTregAudit(audit);

    if (!res.ok || isGatewayError) {
      throw mapHttpError(res.status, isGatewayError, payload, callId, audit.costMicro);
    }

    return {
      data: payload as T,
      audit
    };
  } catch (err) {
    if (err instanceof TregClientError) {
      throw err;
    }
    throw new TregClientError({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Falha de comunicação com o serviço treg.to. Tente novamente em instantes.',
      httpStatus: 503,
      isGatewayError: true
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function callTregOrgApi<T = unknown>(options: {
  path: string;
  method?: 'GET' | 'PUT' | 'POST';
  body?: unknown;
  customerId: string;
  feature: string;
}): Promise<TregCallResult<T>> {
  const token = process.env.TREG_TOKEN?.trim();
  const orgId = resolveTregOrgId();

  if (!token || token === 'trg_live_seu_token_aqui' || !orgId) {
    throw new TregClientError({
      code: 'TREG_NOT_CONFIGURED',
      message: 'Configure TREG_TOKEN e TREG_ORG_ID no servidor para consultar consumo e cotas.',
      httpStatus: 503
    });
  }

  const method = options.method || 'GET';
  const normalizedPath = options.path.startsWith('/') ? options.path : `/${options.path}`;
  const url = `${TREG_BASE_URL}/orgs/${encodeURIComponent(orgId)}${normalizedPath}`;

  const headers: Record<string, string> = {
    'X-Treg-Token': token,
    'X-Treg-Meta': buildTregMetaHeader(options.customerId, options.feature),
    Accept: 'application/json'
  };

  let bodyStr: string | undefined;
  if (options.body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    method,
    headers,
    body: bodyStr,
    cache: 'no-store'
  });

  const callId = res.headers.get('x-treg-call-id');
  const costMicro = Number(res.headers.get('x-treg-cost-micro') || 0);
  const servedBy = res.headers.get('x-treg-served-by');
  const isGatewayError = res.headers.get('x-treg-error') === '1';
  const payload = await parseResponseBody(res);

  const audit: TregAuditMeta = {
    callId,
    costMicro: Number.isFinite(costMicro) ? costMicro : 0,
    servedBy,
    isGatewayError,
    endpoint: normalizedPath,
    feature: options.feature,
    customerId: sanitizeTregTag(options.customerId),
    status: res.status
  };

  logTregAudit(audit);

  if (!res.ok || isGatewayError) {
    throw mapHttpError(res.status, isGatewayError, payload, callId, audit.costMicro);
  }

  return {
    data: payload as T,
    audit
  };
}

/**
 * Simple server-side in-memory TTL cache to deduplicate expensive trend calls (e.g. 1 hour).
 */
class ServerTtlCache {
  private store = new Map<string, { value: unknown; expiresAt: number }>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (this.store.size > 200) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
}

const globalForTregCache = globalThis as typeof globalThis & { __tregServerCache?: ServerTtlCache };
export const tregServerCache = globalForTregCache.__tregServerCache ?? new ServerTtlCache();
globalForTregCache.__tregServerCache = tregServerCache;

export function toPublicTregErrorResponse(err: unknown): {
  status: number;
  body: {
    ok: false;
    configured: boolean;
    errorCode: TregErrorCode;
    error: string;
    quotaExceeded?: boolean;
    callId?: string | null;
  };
} {
  if (err instanceof TregClientError) {
    return {
      status: err.code === 'TREG_NOT_CONFIGURED' ? 200 : err.httpStatus,
      body: {
        ok: false,
        configured: err.code !== 'TREG_NOT_CONFIGURED',
        errorCode: err.code,
        error: err.message,
        quotaExceeded: err.code === 'QUOTA_EXCEEDED',
        callId: err.callId
      }
    };
  }

  return {
    status: 500,
    body: {
      ok: false,
      configured: isTregConfigured(),
      errorCode: 'SERVICE_UNAVAILABLE',
      error: 'Erro interno ao processar a solicitação. Tente novamente.'
    }
  };
}
