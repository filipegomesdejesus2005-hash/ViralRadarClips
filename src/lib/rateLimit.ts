import type { NextRequest } from 'next/server';

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
let lastSweepAt = 0;

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || '127.0.0.1';
}

export function checkRateLimit(
  req: NextRequest,
  namespace: string,
  maxRequests: number,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (now - lastSweepAt > 120_000) {
    lastSweepAt = now;
    for (const [key, b] of buckets.entries()) {
      if (b.timestamps.length === 0 || now - b.timestamps[b.timestamps.length - 1] > 300_000) {
        buckets.delete(key);
      }
    }
  }

  const key = `${namespace}:${getClientIp(req)}`;
  const existing = buckets.get(key) || { timestamps: [] };
  const cutoff = now - windowMs;
  const recent = existing.timestamps.filter((t) => t > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return { allowed: true, retryAfterSec: 0 };
}
