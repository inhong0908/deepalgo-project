import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

const FINNHUB_KEY = process.env.FINNHUB_API_KEY || '';
const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;
const MAX_TICKERS = 20;
const RATE_LIMIT_PER_MIN = 60;

const quoteCache = new Map<string, { data: any; cachedAt: number }>();

async function fetchSingleQuote(ticker: string) {
  try {
    const yRes = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 30 },
      }
    );
    if (yRes.ok) {
      const yData = await yRes.json();
      const result = yData.chart?.result?.[0];
      const meta = result?.meta;
      if (meta?.regularMarketPrice && meta.regularMarketPrice > 0) {
        const curPrice = Math.round(meta.regularMarketPrice * 100) / 100;
        const closes = (result?.indicators?.quote?.[0]?.close || []).filter(
          (c: any) => typeof c === 'number' && c > 0
        );
        let prevClose = curPrice;
        if (closes.length >= 2) {
          const lastClose = Math.round(closes[closes.length - 1] * 100) / 100;
          const secondLastClose = Math.round(closes[closes.length - 2] * 100) / 100;
          prevClose = Math.abs(lastClose - curPrice) <= 0.05 ? secondLastClose : lastClose;
        } else if (typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0) {
          prevClose = Math.round(meta.chartPreviousClose * 100) / 100;
        }

        const dayChange = Math.round((curPrice - prevClose) * 100) / 100;
        const dayChangePct =
          prevClose > 0 ? Math.round(((curPrice - prevClose) / prevClose) * 10000) / 100 : 0;

        const fresh = {
          ticker,
          curPrice,
          prevClose,
          dayChange,
          dayChangePct,
          high: meta.regularMarketDayHigh ?? curPrice,
          low: meta.regularMarketDayLow ?? curPrice,
          stale: false,
          source: 'yahoo_sip',
        };
        quoteCache.set(ticker, { data: fresh, cachedAt: Date.now() });
        return fresh;
      }
    }
  } catch (err) {
    console.warn(`Yahoo quote error for ${ticker}:`, err);
  }

  if (FINNHUB_KEY) {
    try {
      const fhRes = await fetch(
        `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(ticker)}&token=${FINNHUB_KEY}`,
        { next: { revalidate: 30 } }
      );
      if (fhRes.ok) {
        const q = await fhRes.json();
        if (typeof q.c === 'number' && q.c > 0) {
          const curPrice = Math.round(q.c * 100) / 100;
          const prevClose =
            typeof q.pc === 'number' && q.pc > 0 ? Math.round(q.pc * 100) / 100 : curPrice;
          const fresh = {
            ticker,
            curPrice,
            prevClose,
            dayChange: Math.round((curPrice - prevClose) * 100) / 100,
            dayChangePct:
              prevClose > 0 ? Math.round(((curPrice - prevClose) / prevClose) * 10000) / 100 : 0,
            high: q.h ?? curPrice,
            low: q.l ?? curPrice,
            stale: false,
            source: 'finnhub_fallback',
          };
          quoteCache.set(ticker, { data: fresh, cachedAt: Date.now() });
          return fresh;
        }
      }
    } catch (err) {
      console.warn(`Finnhub quote error for ${ticker}:`, err);
    }
  }

  const cached = quoteCache.get(ticker);
  if (cached) {
    return { ...cached.data, stale: true, source: 'stale_cache' };
  }

  return {
    ticker,
    curPrice: 0,
    prevClose: 0,
    dayChange: 0,
    dayChangePct: 0,
    stale: true,
    source: 'unavailable',
  };
}

export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('quote', getClientIp(request), RATE_LIMIT_PER_MIN, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const tickerParam = searchParams.get('ticker') || searchParams.get('tickers') || '';

  if (!tickerParam) {
    return NextResponse.json({ success: false, error: 'Ticker is required' }, { status: 400 });
  }

  const rawList = tickerParam
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  if (rawList.length > MAX_TICKERS) {
    return NextResponse.json(
      { success: false, error: `최대 ${MAX_TICKERS}개 종목까지만 한 번에 조회할 수 있습니다.` },
      { status: 400 }
    );
  }

  for (const t of rawList) {
    if (!TICKER_REGEX.test(t)) {
      return NextResponse.json(
        { success: false, error: `올바르지 않은 티커 형식입니다: ${t}` },
        { status: 400 }
      );
    }
  }

  const uniqueTickers = Array.from(new Set([...rawList, 'USDKRW=X']));
  const results = await Promise.all(uniqueTickers.map((t) => fetchSingleQuote(t)));

  const quotesMap: Record<string, any> = {};
  let usdKrwRate = 1340.0;
  let anyStale = false;

  for (const q of results) {
    if (q.stale) anyStale = true;
    if (q.ticker === 'USDKRW=X') {
      if (q.curPrice > 500) usdKrwRate = q.curPrice;
    } else {
      quotesMap[q.ticker] = q;
    }
  }

  const cacheHeaders = {
    'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
  };

  if (rawList.length === 1 && rawList[0] !== 'USDKRW=X') {
    const single = quotesMap[rawList[0]] || { stale: true };
    return NextResponse.json(
      {
        success: true,
        ...single,
        usdKrwRate,
        stale: Boolean(single.stale),
      },
      { headers: cacheHeaders }
    );
  }

  return NextResponse.json(
    {
      success: true,
      quotes: quotesMap,
      usdKrwRate,
      stale: anyStale,
    },
    { headers: cacheHeaders }
  );
}
