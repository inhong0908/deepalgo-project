import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const SECTOR_ETFS = [
  { ticker: 'SPY', name: 'S&P 500 전체 지수', group: 'Benchmark' },
  { ticker: 'QQQ', name: '나스닥 100 성장지수', group: 'Benchmark' },
  { ticker: 'XLK', name: '기술 · 반도체 · IT', group: 'Sector' },
  { ticker: 'XLF', name: '금융 · 은행 · 결제', group: 'Sector' },
  { ticker: 'XLV', name: '헬스케어 · 바이오', group: 'Sector' },
  { ticker: 'XLE', name: '에너지 · 정유', group: 'Sector' },
  { ticker: 'XLI', name: '산업재 · 방산 · 인프라', group: 'Sector' },
  { ticker: 'XLY', name: '경기소비재 · 유통', group: 'Sector' },
  { ticker: 'XLP', name: '필수소비재 · 식음료', group: 'Sector' },
  { ticker: 'XLC', name: '커뮤니케이션 · 미디어', group: 'Sector' },
  { ticker: 'XLU', name: '유틸리티 · 전력망', group: 'Sector' },
  { ticker: 'XLRE', name: '부동산 · 리츠', group: 'Sector' },
  { ticker: 'XLB', name: '소재 · 화학 · 원자재', group: 'Sector' },
];

async function fetchEtfMetrics(ticker: string) {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1y`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        next: { revalidate: 300 },
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const closes: number[] = (result?.indicators?.quote?.[0]?.close || []).filter(
      (c: any) => typeof c === 'number' && Number.isFinite(c) && c > 0
    );
    if (closes.length < 25) return null;

    const cur = closes[closes.length - 1];
    const prev = closes[closes.length - 2] ?? cur;
    const base20 = closes[Math.max(0, closes.length - 21)];
    const base60 = closes[Math.max(0, closes.length - 61)];
    const ma50 =
      closes.slice(-50).reduce((a, b) => a + b, 0) / Math.min(50, closes.length);
    const ma200 =
      closes.length >= 120
        ? closes.slice(-200).reduce((a, b) => a + b, 0) / Math.min(200, closes.length)
        : ma50;

    return {
      curPrice: Math.round(cur * 100) / 100,
      dayChangePct: prev > 0 ? Math.round(((cur - prev) / prev) * 10000) / 100 : 0,
      ret20Pct: base20 > 0 ? Math.round(((cur - base20) / base20) * 10000) / 100 : 0,
      ret60Pct: base60 > 0 ? Math.round(((cur - base60) / base60) * 10000) / 100 : 0,
      isBullTrend: cur > ma50 && ma50 >= ma200,
      aboveMa200: cur >= ma200,
    };
  } catch {
    return null;
  }
}

/**
 * 미국 S&P 500 11대 섹터 ETF + 벤치마크 ETF 실시간 추세 및 SPY 대비 상대강도 랭킹 API.
 */
export async function GET() {
  try {
    const metrics = await Promise.all(
      SECTOR_ETFS.map(async (item) => {
        const m = await fetchEtfMetrics(item.ticker);
        return { ...item, metrics: m };
      })
    );

    const spyMetric = metrics.find((x) => x.ticker === 'SPY')?.metrics;
    const spyRet60 = spyMetric?.ret60Pct ?? 0;

    const rows = metrics
      .filter((x) => x.metrics !== null)
      .map((x) => {
        const m = x.metrics!;
        const rsVsSpy = Math.round((m.ret60Pct - spyRet60) * 100) / 100;
        let trendLabel = '중립 박스권';
        let tone: 'bull' | 'neutral' | 'bear' = 'neutral';
        if (m.isBullTrend && rsVsSpy >= 0) {
          trendLabel = '주도 섹터 · 정배열';
          tone = 'bull';
        } else if (m.isBullTrend) {
          trendLabel = '추세 정배열';
          tone = 'bull';
        } else if (!m.aboveMa200) {
          trendLabel = '장기 평균선 하회';
          tone = 'bear';
        }
        return {
          ticker: x.ticker,
          name: x.name,
          group: x.group,
          curPrice: m.curPrice,
          dayChangePct: m.dayChangePct,
          ret20Pct: m.ret20Pct,
          ret60Pct: m.ret60Pct,
          rsVsSpy,
          trendLabel,
          tone,
        };
      })
      .sort((a, b) => b.ret60Pct - a.ret60Pct);

    return NextResponse.json(
      { success: true, rows, updatedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } }
    );
  } catch (err) {
    console.error('Sector ETFs error:', err);
    return NextResponse.json(
      { success: false, error: '섹터 ETF 데이터를 불러오지 못했습니다.' },
      { status: 500 }
    );
  }
}
