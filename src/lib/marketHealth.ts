export interface MarketHealthData {
  success: boolean;
  spyPrice: number;
  ma200: number;
  diffPct: number;
  regime: 'bull' | 'caution';
  statusLabel: string;
  summary: string;
  lastBarDate: string;
  history: Record<string, number>;
}

/**
 * S&P 500(SPY) 200일 평균선 대비 위치 및 1년 일별 종가 히스토리를 서버에서 조회한다.
 * SSR 프리패치와 /api/market-health가 공용으로 사용하며 timeoutMs를 통해 지연을 차단한다.
 */
export async function fetchMarketHealth(timeoutMs: number = 3500): Promise<MarketHealthData | null> {
  try {
    const res = await fetch(
      'https://query1.finance.yahoo.com/v8/finance/chart/SPY?interval=1d&range=1y',
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(timeoutMs),
      }
    );

    if (!res.ok) return null;

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps: number[] = result?.timestamp || [];
    const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close || [];

    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    const bars: { date: string; close: number }[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const c = closes[i];
      if (typeof ts === 'number' && typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const dateStr = fmt.format(new Date(ts * 1000));
        bars.push({ date: dateStr, close: Math.round(c * 100) / 100 });
      }
    }

    if (bars.length === 0) return null;

    const latest = bars[bars.length - 1];
    const window200 = bars.slice(-200);
    const ma200Raw = window200.reduce((sum, b) => sum + b.close, 0) / window200.length;
    const ma200 = Math.round(ma200Raw * 100) / 100;
    const diffPct = ma200 > 0 ? Math.round(((latest.close - ma200) / ma200) * 10000) / 100 : 0;
    const isBull = latest.close >= ma200;

    const history: Record<string, number> = {};
    for (const b of bars) {
      history[b.date] = b.close;
    }

    return {
      success: true,
      spyPrice: latest.close,
      ma200,
      diffPct,
      regime: isBull ? 'bull' : 'caution',
      statusLabel: isBull ? '상승 우호 구간' : '방어 경계 구간',
      summary: isBull
        ? '미국 대표 지수(SPY)가 장기 200일 평균선 위에 있어 전반적인 시장 추세가 우호적입니다.'
        : '미국 대표 지수(SPY)가 장기 200일 평균선 아래로 내려와 보수적인 위험 관리가 필요한 구간입니다.',
      lastBarDate: latest.date,
      history,
    };
  } catch (err) {
    console.warn('fetchMarketHealth warning:', err);
    return null;
  }
}
