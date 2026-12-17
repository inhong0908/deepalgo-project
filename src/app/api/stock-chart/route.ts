import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;
const RANGE_MAP: Record<string, { yahooRange: string; sliceLast?: number }> = {
  '1w': { yahooRange: '1mo', sliceLast: 7 },
  '1m': { yahooRange: '1mo' },
  '3m': { yahooRange: '3mo' },
  '6m': { yahooRange: '6mo' },
  '1y': { yahooRange: '1y' },
};

/**
 * 딥알고 자체 차트용 일봉 OHLCV 데이터 + 공식 실시간가(regularMarketPrice) 정합 보정 API.
 */
export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('stock_chart', getClientIp(request), 60, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const ticker = (searchParams.get('ticker') || '').trim().toUpperCase();
  const rangeKey = (searchParams.get('range') || '3m').trim().toLowerCase();

  if (!ticker || !TICKER_REGEX.test(ticker)) {
    return NextResponse.json({ success: false, error: 'Invalid ticker' }, { status: 400 });
  }

  const cfg = RANGE_MAP[rangeKey] || RANGE_MAP['3m'];

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        ticker
      )}?interval=1d&range=${cfg.yahooRange}`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 120 },
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: 'Upstream chart unavailable' },
        { status: 502 }
      );
    }

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const meta = result?.meta || {};
    const timestamps: number[] = result?.timestamp || [];
    const quote = result?.indicators?.quote?.[0] || {};
    const opens: (number | null)[] = quote.open || [];
    const highs: (number | null)[] = quote.high || [];
    const lows: (number | null)[] = quote.low || [];
    const closes: (number | null)[] = quote.close || [];
    const volumes: (number | null)[] = quote.volume || [];

    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    const bars: {
      date: string;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }[] = [];

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const c = closes[i];
      if (typeof ts !== 'number' || typeof c !== 'number' || !Number.isFinite(c) || c <= 0) {
        continue;
      }
      const dateStr = fmt.format(new Date(ts * 1000));
      const o = typeof opens[i] === 'number' && Number.isFinite(opens[i]) ? (opens[i] as number) : c;
      const h = typeof highs[i] === 'number' && Number.isFinite(highs[i]) ? (highs[i] as number) : c;
      const l = typeof lows[i] === 'number' && Number.isFinite(lows[i]) ? (lows[i] as number) : c;
      const v = typeof volumes[i] === 'number' && Number.isFinite(volumes[i]) ? (volumes[i] as number) : 0;

      // 동일 날짜 중복 봉 방지 (최신 값으로 덮어쓰기)
      const item = {
        date: dateStr,
        open: Math.round(o * 100) / 100,
        high: Math.round(h * 100) / 100,
        low: Math.round(l * 100) / 100,
        close: Math.round(c * 100) / 100,
        volume: Math.max(0, Math.round(v)),
      };
      if (bars.length > 0 && bars[bars.length - 1].date === dateStr) {
        bars[bars.length - 1] = item;
      } else {
        bars.push(item);
      }
    }

    if (bars.length === 0) {
      return NextResponse.json({ success: false, error: 'No valid chart bars' }, { status: 404 });
    }

    // 공식 실시간 가격(regularMarketPrice)과 마지막 일봉 종가 정합 동기화
    const livePrice =
      typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0
        ? Math.round(meta.regularMarketPrice * 100) / 100
        : bars[bars.length - 1].close;

    if (livePrice > 0) {
      bars[bars.length - 1].close = livePrice;
      if (livePrice > bars[bars.length - 1].high) bars[bars.length - 1].high = livePrice;
      if (livePrice < bars[bars.length - 1].low) bars[bars.length - 1].low = livePrice;
    }

    const slicedBars = cfg.sliceLast ? bars.slice(-cfg.sliceLast) : bars;

    return NextResponse.json(
      {
        success: true,
        ticker,
        curPrice: livePrice,
        bars: slicedBars,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
        },
      }
    );
  } catch (err) {
    console.error('Stock chart API error:', err);
    return NextResponse.json({ success: false, error: 'Chart fetch failed' }, { status: 500 });
  }
}
