import { NextRequest, NextResponse } from 'next/server';
import { STOCK_BY_SYMBOL } from '@/lib/stockNames';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const OVERSOLD_WATCH_POOL = [
  'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO',
  'PLTR', 'AMD', 'NFLX', 'COST', 'QCOM', 'MU', 'CRWD', 'PANW',
  'LLY', 'UNH', 'JPM', 'V', 'MA', 'CRM', 'WMT', 'ORCL',
  'DIS', 'UBER', 'APP', 'SMCI', 'NDAQ', 'LH', 'RVTY', 'KO',
];

interface DailyBar {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function calcWilderRsi(closes: number[], period: number): number {
  if (closes.length < period + 2) return 50;
  let avgGain = 0;
  let avgLoss = 0;
  const alpha = 1.0 / period;

  for (let i = 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    if (i === 1) {
      avgGain = gain;
      avgLoss = loss;
    } else {
      avgGain = alpha * gain + (1 - alpha) * avgGain;
      avgLoss = alpha * loss + (1 - alpha) * avgLoss;
    }
  }
  const rs = avgGain / (avgLoss + 1e-9);
  return 100.0 - 100.0 / (1.0 + rs);
}

function calcSma(values: number[], period: number): number {
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

function calcSampleStd(values: number[], period: number): number {
  const slice = values.slice(-period);
  if (slice.length < 2) return 0;
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (slice.length - 1);
  return Math.sqrt(variance);
}

function calcSmaAtr14(bars: DailyBar[]): number {
  if (bars.length < 15) return 0;
  const slice = bars.slice(-14);
  const startIdx = bars.length - 14;
  let trSum = 0;
  for (let i = 0; i < slice.length; i += 1) {
    const cur = slice[i];
    const prevClose = bars[startIdx + i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trSum += tr;
  }
  return trSum / 14;
}

async function fetchSpyBullRegime(): Promise<boolean> {
  try {
    const res = await fetch(
      'https://query1.finance.yahoo.com/v8/finance/chart/SPY?interval=1d&range=1y',
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        next: { revalidate: 900 },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return true;
    const json = await res.json();
    const closes: number[] = (json?.chart?.result?.[0]?.indicators?.quote?.[0]?.close || []).filter(
      (c: unknown): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0
    );
    if (closes.length < 200) return true;
    const cur = closes[closes.length - 1];
    const ma200 = calcSma(closes, 200);
    return cur >= ma200;
  } catch {
    return true;
  }
}

async function evalPullbackCandidate(ticker: string, minDisparityPct: number) {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1y`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        next: { revalidate: 900 },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const quote = json?.chart?.result?.[0]?.indicators?.quote?.[0];
    if (!quote) return null;

    const opens: Array<number | null> = quote.open || [];
    const highs: Array<number | null> = quote.high || [];
    const lows: Array<number | null> = quote.low || [];
    const closesRaw: Array<number | null> = quote.close || [];
    const vols: Array<number | null> = quote.volume || [];

    const bars: DailyBar[] = [];
    for (let i = 0; i < closesRaw.length; i += 1) {
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closesRaw[i];
      const v = vols[i] ?? 1;
      if (
        typeof o === 'number' && Number.isFinite(o) && o > 0 &&
        typeof h === 'number' && Number.isFinite(h) && h > 0 &&
        typeof l === 'number' && Number.isFinite(l) && l > 0 &&
        typeof c === 'number' && Number.isFinite(c) && c > 0
      ) {
        bars.push({ open: o, high: h, low: l, close: c, volume: typeof v === 'number' && Number.isFinite(v) ? v : 1 });
      }
    }
    if (bars.length < 200) return null;

    const closes = bars.map((b) => b.close);
    const curBar = bars[bars.length - 1];
    const prevBar = bars[bars.length - 2];
    const prev5Close = closes[Math.max(0, closes.length - 6)] ?? curBar.close;

    const cur = curBar.close;
    const ma5 = calcSma(closes, 5);
    const ma10 = calcSma(closes, 10);
    const ma20 = calcSma(closes, 20);
    const ma25 = calcSma(closes, 25);
    const ma200 = calcSma(closes, 200);
    const std20 = calcSampleStd(closes, 20);
    const lowerBB20 = std20 > 0 ? ma20 - 2.0 * std20 : ma20 * 0.95;

    // 1. 장기 상승 추세(200일선 위) 유지 종목만 대상
    if (cur <= ma200) return null;

    // 2. 시가 갭하락 -5% 초과 어닝쇼크 급락 트랩 제외
    const gapPct = prevBar.close > 0 ? (curBar.open - prevBar.close) / prevBar.close : 0;
    if (gapPct < -0.05) return null;

    // 3. M&A 가격고정/초저변동성 제외 (ATR14 / 현재가 >= 0.6%)
    const atr14 = calcSmaAtr14(bars);
    if (atr14 <= 0 || atr14 / cur < 0.006) return null;

    // 4. 연속 하락 일수 & 이격도 & RSI(5)
    let downDays = 0;
    for (let k = closes.length - 1; k >= 1 && downDays < 9; k -= 1) {
      if (closes[k] < closes[k - 1]) {
        downDays += 1;
      } else {
        break;
      }
    }

    const disparity25 = Math.round(((cur - ma25) / ma25) * 10000) / 100;
    const rsi5 = Math.round(calcWilderRsi(closes, 5) * 10) / 10;
    const ret5dPct = prev5Close > 0 ? Math.round(((cur - prev5Close) / prev5Close) * 10000) / 100 : 0;
    const dayChangePct = prevBar.close > 0 ? Math.round(((cur - prevBar.close) / prevBar.close) * 10000) / 100 : 0;
    const high52w = Math.max(...closes);
    const fromHigh52wPct = high52w > 0 ? Math.round(((cur - high52w) / high52w) * 10000) / 100 : 0;

    // Tier 1 집중 구간: (RSI(5) <= 25 또는 20BB 하단 이탈) + 2거래일 이상 연속 하락 + 25일선 이격도 기준
    const isPullbackZone =
      (rsi5 <= 25.0 || cur <= lowerBB20) &&
      downDays >= 2 &&
      disparity25 <= minDisparityPct;

    let statusLabel = '장기 추세 내 안정권';
    if (isPullbackZone) {
      statusLabel = 'Tier 1 과매도 집중 구간';
    } else if (disparity25 <= -2.0) {
      statusLabel = '단기 눌림목 관찰 구간';
    }

    const tp1Target = Math.round(Math.max(ma5, cur * 1.025) * 100) / 100;
    const tp2Target = Math.round(Math.max(tp1Target * 1.02, ma10, cur * 1.045) * 100) / 100;
    const rawStop = Math.max(curBar.low - atr14, cur * 0.945);
    const stopLoss = Math.round((rawStop >= cur ? cur * 0.945 : rawStop) * 100) / 100;

    const known = STOCK_BY_SYMBOL.get(ticker);
    return {
      ticker,
      companyName: known?.koName ? `${known.koName} (${known.name})` : (known?.name || ticker),
      curPrice: Math.round(cur * 100) / 100,
      dayChangePct,
      ret5dPct,
      disparity25,
      rsi5,
      downDays,
      tp1Target,
      tp2Target,
      stopLoss,
      fromHigh52wPct,
      statusLabel,
      isPullbackZone,
    };
  } catch {
    return null;
  }
}

/**
 * S&P 500 대형 주도주 중 장기 상승 추세(>MA200)를 유지하면서
 * Tier 1 단기 과매도 반등 기준에 근접/진입한 종목 레이더 API.
 */
export async function GET(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit('oversold_radar', ip, 30, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSec);
    }

    const isBullMarket = await fetchSpyBullRegime();
    const minDisparityPct = isBullMarket ? -6.0 : -8.0;

    const evaluated = (
      await Promise.all(OVERSOLD_WATCH_POOL.map((t) => evalPullbackCandidate(t, minDisparityPct)))
    ).filter((x): x is NonNullable<typeof x> => x !== null);

    // Tier 1 집중 구간 우선, 동일 그룹 내 25일선 이격도 오름차순 상위 10종목 정렬
    const rows = evaluated
      .sort((a, b) => {
        if (a.isPullbackZone !== b.isPullbackZone) return a.isPullbackZone ? -1 : 1;
        return a.disparity25 - b.disparity25;
      })
      .slice(0, 10);

    return NextResponse.json(
      {
        success: true,
        rows,
        isBullMarket,
        minDisparityPct,
        pullbackCount: evaluated.filter((x) => x.isPullbackZone).length,
        scannedCount: OVERSOLD_WATCH_POOL.length,
        updatedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800' } }
    );
  } catch (err) {
    console.error('Oversold radar error:', err);
    return NextResponse.json(
      { success: false, error: '단기 과매도 레이더 데이터를 불러오지 못했습니다.' },
      { status: 500 }
    );
  }
}
