import { NextRequest, NextResponse } from 'next/server';

interface RateEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Map<string, RateEntry>>();
const MAX_BUCKET_KEYS = 2000;

export function getClientIp(req: NextRequest | Request): string {
  const fwd = req.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

/**
 * 경량 인메모리 레이트 리미터 (서버리스 인스턴스 단위 DDoS/연타 완화용).
 */
export function checkRateLimit(
  bucketName: string,
  key: string,
  maxRequests: number,
  windowMs: number = 60_000
): { allowed: boolean; retryAfterSec: number } {
  let bucket = buckets.get(bucketName);
  if (!bucket) {
    bucket = new Map<string, RateEntry>();
    buckets.set(bucketName, bucket);
  }

  const now = Date.now();
  if (bucket.size >= MAX_BUCKET_KEYS) {
    for (const [k, v] of Array.from(bucket.entries())) {
      if (now > v.resetAt) {
        bucket.delete(k);
      }
    }
    if (bucket.size >= MAX_BUCKET_KEYS) {
      bucket.clear();
    }
  }

  const entry = bucket.get(key);
  if (!entry || now > entry.resetAt) {
    bucket.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function rateLimitExceededResponse(retryAfterSec?: number) {
  return NextResponse.json(
    { success: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' },
    {
      status: 429,
      headers: retryAfterSec ? { 'Retry-After': String(retryAfterSec) } : undefined,
    }
  );
}
