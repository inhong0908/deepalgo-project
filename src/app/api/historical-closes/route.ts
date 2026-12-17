import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;
const MAX_TICKERS = 20;

async function fetchTickerDailyCloses(symbol: string, timeZone: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 900 },
      }
    );
    if (!res.ok) return out;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps: number[] = result?.timestamp || [];
    const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close || [];

    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const c = closes[i];
      if (typeof ts === 'number' && typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const dStr = fmt.format(new Date(ts * 1000));
        out[dStr] = Math.round(c * 100) / 100;
      }
    }
  } catch (err) {
    console.warn(`Historical closes error for ${symbol}:`, err);
  }
  return out;
}

/**
 * 보유 종목의 최근 3개월 일봉 종가와 원/달러 환율(USDKRW=X) 일별 종가를 반환해
 * 미접속 평일 자산 스냅샷 빈 구간을 자동 복원하는 데 사용한다.
 */
export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('historical_closes', getClientIp(request), 30, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const tickerParam = searchParams.get('tickers') || '';

  const tickers = Array.from(
    new Set(
      tickerParam
        .split(',')
        .map((t) => t.trim().toUpperCase())
        .filter((t) => TICKER_REGEX.test(t))
    )
  ).slice(0, MAX_TICKERS);

  if (tickers.length === 0) {
    return NextResponse.json({ success: false, error: '유효한 티커가 필요합니다.' }, { status: 400 });
  }

  const [fxMap, ...tickerMaps] = await Promise.all([
    fetchTickerDailyCloses('USDKRW=X', 'Asia/Seoul'),
    ...tickers.map((t) => fetchTickerDailyCloses(t, 'America/New_York')),
  ]);

  const closes: Record<string, Record<string, number>> = {};
  tickers.forEach((t, idx) => {
    closes[t] = tickerMaps[idx];
  });

  return NextResponse.json(
    { success: true, closes, fx: fxMap },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800',
      },
    }
  );
}
