import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const TICKER_REGEX = /^[A-Z0-9.\-=^]{1,12}$/;
const MAX_ITEMS = 40;
const MAX_UNIQUE_TICKERS = 30;

interface ParsedItem {
  id: string;
  ticker: string;
  entryPrice: number;
  entryDate: string;
}

export interface PortfolioRiskMetrics {
  nAtr: number;
  curPrice: number;
  stopLoss: number;
  stopLossDistPct: number;
  chandelierExit: number;
  effectiveExit: number;
  effectiveExitType: 'chandelier' | 'profit_floor' | 'stop_loss';
  chandelierArmed: boolean;
  peakCloseReturnPct: number;
  activationPrice: number;
  profitFloorStop: number;
}

interface TickerChartSeries {
  bars: Array<{ date: string; high: number; low: number; close: number }>;
  nAtr: number;
  curPrice: number;
}

async function fetchTickerSeries(ticker: string): Promise<TickerChartSeries | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2y`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 60 },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const ts: number[] = result?.timestamp || [];
    const quote = result?.indicators?.quote?.[0];
    if (!quote || ts.length === 0) return null;

    const highsRaw: Array<number | null> = quote.high || [];
    const lowsRaw: Array<number | null> = quote.low || [];
    const closesRaw: Array<number | null> = quote.close || [];
    const fmtNy = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    const bars: Array<{ date: string; high: number; low: number; close: number }> = [];
    for (let i = 0; i < ts.length; i += 1) {
      const h = highsRaw[i];
      const l = lowsRaw[i];
      const c = closesRaw[i];
      if (
        typeof h === 'number' && Number.isFinite(h) && h > 0 &&
        typeof l === 'number' && Number.isFinite(l) && l > 0 &&
        typeof c === 'number' && Number.isFinite(c) && c > 0
      ) {
        bars.push({ date: fmtNy.format(new Date(ts[i] * 1000)), high: h, low: l, close: c });
      }
    }
    if (bars.length < 2) return null;

    // 20일 지수이동평균(EMA) ATR 계산 (터틀봇/딥알고 엔진과 동일 alpha = 1/20)
    const alpha = 1 / 20;
    let emaAtr = bars[0].high - bars[0].low;
    for (let i = 1; i < bars.length; i += 1) {
      const prevC = bars[i - 1].close;
      const tr = Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - prevC),
        Math.abs(bars[i].low - prevC)
      );
      emaAtr = alpha * tr + (1 - alpha) * emaAtr;
    }

    const nAtr = Math.round(emaAtr * 100) / 100;
    const metaPrice = Number(result?.meta?.regularMarketPrice || 0);
    const curPrice =
      metaPrice > 0
        ? Math.round(metaPrice * 100) / 100
        : Math.round(bars[bars.length - 1].close * 100) / 100;

    return { bars, nAtr, curPrice };
  } catch {
    return null;
  }
}

function computeRiskFromSeries(item: ParsedItem, series: TickerChartSeries): PortfolioRiskMetrics {
  const { bars, nAtr, curPrice } = series;
  const entry = item.entryPrice;

  let highestClose = entry;
  let highestHigh = entry;
  const minDate = item.entryDate ? item.entryDate.slice(0, 10) : bars[Math.max(0, bars.length - 60)].date;
  for (const b of bars) {
    if (b.date < minDate) continue;
    if (b.close > highestClose) highestClose = b.close;
    if (b.high > highestHigh) highestHigh = b.high;
  }
  if (curPrice > highestClose) highestClose = curPrice;
  if (curPrice > highestHigh) highestHigh = curPrice;

  const peakCloseReturnPct = entry > 0 ? Math.round(((highestClose - entry) / entry) * 10000) / 100 : 0;
  const chandelierArmed = peakCloseReturnPct >= 8.0;
  const activationPrice = Math.round(entry * 1.08 * 100) / 100;
  const profitFloorStop = Math.round(entry * 1.01 * 100) / 100;

  const stopLoss = nAtr > 0 ? Math.round((entry - 2.5 * nAtr) * 100) / 100 : Math.round(entry * 0.9 * 100) / 100;
  const stopLossDistPct = curPrice > 0 ? Math.round(((curPrice - stopLoss) / curPrice) * 10000) / 100 : 0;
  const chandelierExit = nAtr > 0 ? Math.round((highestHigh - 4.0 * nAtr) * 100) / 100 : Math.round(entry * 0.9 * 100) / 100;

  const floorStop = chandelierArmed ? Math.max(stopLoss, profitFloorStop) : stopLoss;
  const useChandelier = chandelierArmed && chandelierExit > entry && chandelierExit >= floorStop;
  const effectiveExit = useChandelier ? chandelierExit : floorStop;
  const effectiveExitType: 'chandelier' | 'profit_floor' | 'stop_loss' =
    useChandelier ? 'chandelier' : chandelierArmed ? 'profit_floor' : 'stop_loss';

  return {
    nAtr,
    curPrice,
    stopLoss,
    stopLossDistPct,
    chandelierExit,
    effectiveExit,
    effectiveExitType,
    chandelierArmed,
    peakCloseReturnPct,
    activationPrice,
    profitFloorStop,
  };
}

/**
 * 회원 개인 포트폴리오 보유 종목별 -2.5N 종가 손절선, 종가 +8% 활성화 여부, -4.0N 샹들리에 추적선 계산 API.
 */
export async function GET(request: NextRequest) {
  const ipLimit = checkRateLimit('portfolio_risk', getClientIp(request), 30, 60_000);
  if (!ipLimit.allowed) {
    return rateLimitExceededResponse(ipLimit.retryAfterSec);
  }

  const { searchParams } = new URL(request.url);
  const raw = searchParams.get('items') || '';
  const items: ParsedItem[] = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, MAX_ITEMS)
    .map((part) => {
      const [id, tickerRaw, entryRaw, dateRaw] = part.split(':');
      const ticker = String(tickerRaw || '').trim().toUpperCase();
      const entryPrice = Number(entryRaw || 0);
      const entryDate = String(dateRaw || '').trim().slice(0, 10);
      return { id: id || ticker, ticker, entryPrice, entryDate };
    })
    .filter((x) => TICKER_REGEX.test(x.ticker) && Number.isFinite(x.entryPrice) && x.entryPrice > 0);

  if (items.length === 0) {
    return NextResponse.json({ success: true, risks: {} });
  }

  const uniqueTickers = Array.from(new Set(items.map((it) => it.ticker))).slice(0, MAX_UNIQUE_TICKERS);
  const seriesEntries = await Promise.all(
    uniqueTickers.map(async (ticker) => [ticker, await fetchTickerSeries(ticker)] as const)
  );
  const seriesMap = new Map<string, TickerChartSeries>();
  for (const [ticker, series] of seriesEntries) {
    if (series) seriesMap.set(ticker, series);
  }

  const risks: Record<string, PortfolioRiskMetrics> = {};
  for (const it of items) {
    const series = seriesMap.get(it.ticker);
    if (series) {
      risks[it.id] = computeRiskFromSeries(it, series);
    }
  }

  return NextResponse.json(
    { success: true, risks },
    { headers: { 'Cache-Control': 'private, max-age=60' } }
  );
}
