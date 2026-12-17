import { NextRequest, NextResponse } from 'next/server';
import { STOCK_BY_SYMBOL } from '@/lib/stockNames';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;

interface OhlcBar {
  date: string;
  high: number;
  low: number;
  close: number;
  volume: number;
}

async function fetchYahooBars(symbol: string): Promise<{ bars: OhlcBar[]; metaName: string }> {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`,
    {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      next: { revalidate: 300 },
    }
  );
  if (!res.ok) {
    return { bars: [], metaName: '' };
  }
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const meta = result?.meta || {};
  const timestamps: number[] = result?.timestamp || [];
  const quote = result?.indicators?.quote?.[0] || {};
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

  const bars: OhlcBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const c = closes[i];
    const h = highs[i] ?? c;
    const l = lows[i] ?? c;
    const v = volumes[i] ?? 0;
    if (
      typeof ts === 'number' &&
      typeof c === 'number' &&
      typeof h === 'number' &&
      typeof l === 'number' &&
      Number.isFinite(c) &&
      c > 0
    ) {
      bars.push({
        date: fmt.format(new Date(ts * 1000)),
        high: h,
        low: l,
        close: c,
        volume: typeof v === 'number' && Number.isFinite(v) ? v : 0,
      });
    }
  }

  const metaName = String(meta.shortName || meta.longName || '').trim();
  return { bars, metaName };
}

/**
 * 개별 미국 종목의 공개 시장 기반 정량 지표(이평선 추세, 52주 위치, ATR%, SPY 대비 60일 상대강도)를 산출한다.
 */
export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('stock_research', getClientIp(request), 40, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const rawTicker = (searchParams.get('ticker') || '').trim().toUpperCase();

  if (!rawTicker || !TICKER_REGEX.test(rawTicker)) {
    return NextResponse.json(
      { success: false, error: '유효한 미국 영문 티커를 입력해 주세요. (예: NVDA, AAPL)' },
      { status: 400 }
    );
  }

  try {
    const [stockRes, spyRes] = await Promise.all([
      fetchYahooBars(rawTicker),
      fetchYahooBars('SPY'),
    ]);

    const bars = stockRes.bars;
    if (bars.length < 20) {
      return NextResponse.json(
        { success: false, error: `'${rawTicker}' 종목의 일봉 데이터를 찾을 수 없습니다.` },
        { status: 404 }
      );
    }

    const latest = bars[bars.length - 1];
    const prev = bars[bars.length - 2] || latest;
    const curPrice = Math.round(latest.close * 100) / 100;
    const prevClose = Math.round(prev.close * 100) / 100;
    const dayChangePct =
      prevClose > 0 ? Math.round(((curPrice - prevClose) / prevClose) * 10000) / 100 : 0;

    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const ma50 =
      bars.length >= 50
        ? Math.round(avg(bars.slice(-50).map((b) => b.close)) * 100) / 100
        : Math.round(avg(bars.map((b) => b.close)) * 100) / 100;
    const ma200 =
      bars.length >= 120
        ? Math.round(avg(bars.slice(-200).map((b) => b.close)) * 100) / 100
        : null;

    const distMa50Pct = ma50 > 0 ? Math.round(((curPrice - ma50) / ma50) * 10000) / 100 : 0;
    const distMa200Pct =
      ma200 && ma200 > 0 ? Math.round(((curPrice - ma200) / ma200) * 10000) / 100 : null;

    let trendLabel = '중립 추세';
    let trendTone: 'bull' | 'neutral' | 'bear' = 'neutral';
    if (ma200 !== null) {
      if (curPrice > ma50 && ma50 > ma200) {
        trendLabel = '장·단기 정배열 상승';
        trendTone = 'bull';
      } else if (curPrice < ma50 && curPrice < ma200) {
        trendLabel = '장·단기 평균선 하회';
        trendTone = 'bear';
      } else if (curPrice >= ma200) {
        trendLabel = '200일선 위 단기 조정';
        trendTone = 'neutral';
      } else {
        trendLabel = '200일선 아래 반등 시도';
        trendTone = 'neutral';
      }
    }

    const high52w = Math.round(Math.max(...bars.map((b) => b.high)) * 100) / 100;
    const low52w = Math.round(Math.min(...bars.map((b) => b.low)) * 100) / 100;
    const fromHigh52wPct =
      high52w > 0 ? Math.round(((curPrice - high52w) / high52w) * 10000) / 100 : 0;
    const posIn52wPct =
      high52w > low52w
        ? Math.min(100, Math.max(0, Math.round(((curPrice - low52w) / (high52w - low52w)) * 100)))
        : 50;

    // 20일 True Range 평균(ATR)
    const trList: number[] = [];
    for (let i = Math.max(1, bars.length - 20); i < bars.length; i++) {
      const b = bars[i];
      const pc = bars[i - 1].close;
      const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
      trList.push(tr);
    }
    const atr20 = trList.length > 0 ? Math.round(avg(trList) * 100) / 100 : 0;
    const atrPct = curPrice > 0 ? Math.round((atr20 / curPrice) * 10000) / 100 : 0;

    // 20일 평균 거래량 대비 비율
    const recentVols = bars.slice(-21, -1).map((b) => b.volume).filter((v) => v > 0);
    const volMa20 = recentVols.length > 0 ? avg(recentVols) : latest.volume;
    const volRatio = volMa20 > 0 ? Math.round((latest.volume / volMa20) * 100) / 100 : 1;

    // SPY 대비 60거래일 상대강도
    const lookback = Math.min(60, bars.length - 1, Math.max(1, spyRes.bars.length - 1));
    const stockBase = bars[bars.length - 1 - lookback].close;
    const ret60Pct =
      stockBase > 0 ? Math.round(((curPrice - stockBase) / stockBase) * 10000) / 100 : 0;
    let spyRet60Pct = 0;
    if (spyRes.bars.length > lookback) {
      const spyCur = spyRes.bars[spyRes.bars.length - 1].close;
      const spyBase = spyRes.bars[spyRes.bars.length - 1 - lookback].close;
      if (spyBase > 0) {
        spyRet60Pct = Math.round(((spyCur - spyBase) / spyBase) * 10000) / 100;
      }
    }
    const rsVsSpy60 = Math.round((ret60Pct - spyRet60Pct) * 100) / 100;

    const known = STOCK_BY_SYMBOL.get(rawTicker);
    const companyName = known?.koName
      ? `${known.koName} (${stockRes.metaName || known.name})`
      : stockRes.metaName || known?.name || rawTicker;

    const recentCloses = bars.slice(-60).map((b) => ({
      date: b.date,
      close: Math.round(b.close * 100) / 100,
    }));

    return NextResponse.json(
      {
        success: true,
        ticker: rawTicker,
        companyName,
        lastBarDate: latest.date,
        curPrice,
        dayChangePct,
        ma50,
        ma200,
        distMa50Pct,
        distMa200Pct,
        trendLabel,
        trendTone,
        high52w,
        low52w,
        fromHigh52wPct,
        posIn52wPct,
        atr20,
        atrPct,
        volRatio,
        ret60Pct,
        spyRet60Pct,
        rsVsSpy60,
        recentCloses,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    console.error('Stock research API error:', err);
    return NextResponse.json(
      { success: false, error: '종목 정량 데이터를 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
