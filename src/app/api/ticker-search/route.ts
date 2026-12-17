import { NextRequest, NextResponse } from 'next/server';
import { STOCK_BY_SYMBOL, STOCK_CATALOG, StockCatalogItem } from '@/lib/stockNames';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const US_EXCHANGES = new Set([
  'NMS', 'NYQ', 'NGM', 'NCM', 'PCX', 'ASE', 'BTS', 'NYS', 'NAS', 'ARC', 'BATS',
]);

export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('ticker_search', getClientIp(request), 60, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get('q') || '').trim();

  if (!rawQuery) {
    return NextResponse.json({ success: true, results: [] });
  }

  const qLower = rawQuery.toLowerCase();
  const qUpper = rawQuery.toUpperCase();

  // 1. 로컬 사전 매칭 (한글명 + 티커 접두/포함 + 영문명)
  const localMatches = STOCK_CATALOG.filter(
    (item) =>
      item.symbol.startsWith(qUpper) ||
      item.symbol.includes(qUpper) ||
      (item.koName && item.koName.toLowerCase().includes(qLower)) ||
      item.name.toLowerCase().includes(qLower)
  ).sort((a, b) => {
    const aExact = a.symbol === qUpper ? 0 : a.symbol.startsWith(qUpper) ? 1 : 2;
    const bExact = b.symbol === qUpper ? 0 : b.symbol.startsWith(qUpper) ? 1 : 2;
    return aExact - bExact;
  });

  const merged = new Map<string, StockCatalogItem>();
  for (const item of localMatches.slice(0, 15)) {
    merged.set(item.symbol, item);
  }

  // 2. 영문/숫자 검색어인 경우 Yahoo Finance 실시간 검색으로 미국 전체 상장 주식/ETF 보강
  const hasKorean = /[가-힣]/.test(rawQuery);
  if (!hasKorean && /^[A-Za-z0-9.\- ]{1,30}$/.test(rawQuery)) {
    try {
      const yUrl = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        rawQuery
      )}&quotesCount=20&newsCount=0&enableFuzzyQuery=true`;
      const yRes = await fetch(yUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 300 },
      });
      if (yRes.ok) {
        const yData = await yRes.json();
        const quotes = Array.isArray(yData?.quotes) ? yData.quotes : [];
        for (const q of quotes) {
          const quoteType = String(q?.quoteType || '').toUpperCase();
          const exchCode = String(q?.exchange || '').toUpperCase();
          const symbol = String(q?.symbol || '').trim().toUpperCase();
          if (!symbol || symbol.includes('.')) continue;
          if (quoteType !== 'EQUITY' && quoteType !== 'ETF') continue;
          if (exchCode && !US_EXCHANGES.has(exchCode)) continue;

          const name = String(q?.shortname || q?.longname || symbol).trim();
          const exchDisp = String(q?.exchDisp || exchCode || 'US').trim();
          if (!merged.has(symbol)) {
            merged.set(symbol, {
              symbol,
              name,
              koName: STOCK_BY_SYMBOL.get(symbol)?.koName,
              exchange: exchDisp,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Yahoo search error:', err);
    }
  }

  const results = Array.from(merged.values())
    .sort((a, b) => {
      const score = (item: StockCatalogItem) => {
        if (item.symbol === qUpper) return 0;
        if (item.symbol.startsWith(qUpper)) return 1;
        if (item.koName && item.koName.toLowerCase().includes(qLower)) return 2;
        return 3;
      };
      return score(a) - score(b);
    })
    .slice(0, 20);

  return NextResponse.json(
    { success: true, results },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    }
  );
}
