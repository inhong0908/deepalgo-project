import { NextRequest, NextResponse } from 'next/server';
import { STOCK_BY_SYMBOL, translateYahooSector } from '@/lib/stockNames';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;

/**
 * 보유 종목들의 섹터 분류(한글)를 조회한다. (로컬 사전 우선 + 미등록 티커 Yahoo Search 폴백)
 */
export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('ticker_sectors', getClientIp(request), 40, 60_000);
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
  ).slice(0, 20);

  if (tickers.length === 0) {
    return NextResponse.json({ success: true, sectors: {} });
  }

  const sectors: Record<string, string> = {};
  const needLookup: string[] = [];

  for (const t of tickers) {
    const known = STOCK_BY_SYMBOL.get(t);
    if (known?.sector) {
      sectors[t] = known.sector;
    } else {
      needLookup.push(t);
    }
  }

  await Promise.all(
    needLookup.map(async (t) => {
      try {
        const res = await fetch(
          `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(t)}&quotesCount=3&newsCount=0`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            next: { revalidate: 3600 },
          }
        );
        if (res.ok) {
          const json = await res.json();
          const match = (json?.quotes || []).find(
            (q: any) => String(q?.symbol || '').toUpperCase() === t
          ) || json?.quotes?.[0];
          const quoteType = String(match?.quoteType || '').toUpperCase();
          if (quoteType === 'ETF') {
            sectors[t] = '지수 · 섹터 ETF';
          } else {
            sectors[t] = translateYahooSector(match?.sectorDisp);
          }
        } else {
          sectors[t] = '기타 · 개별 종목';
        }
      } catch {
        sectors[t] = '기타 · 개별 종목';
      }
    })
  );

  return NextResponse.json(
    { success: true, sectors },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
      },
    }
  );
}
