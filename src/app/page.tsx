import React from 'react';
import HomeLandingClient, { ClosedStatsSummary } from '@/components/HomeLandingClient';
import { fetchMarketHealth } from '@/lib/marketHealth';

export const revalidate = 60;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

async function fetchClosedSignalStats(): Promise<ClosedStatsSummary | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/algo_signals?status=eq.closed&signal_type=not.ilike.*${encodeURIComponent('과매도')}*&select=entry_date,return_pct,signal_type`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        next: { revalidate: 60 },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return null;
    const rawData = await res.json();
    if (!Array.isArray(rawData) || rawData.length === 0) return null;
    const data = rawData.filter((r: any) => !String(r?.signal_type || '').includes('과매도'));
    if (data.length === 0) return null;

    const rets = data
      .map((r: any) => Number(r.return_pct))
      .filter((n: number) => Number.isFinite(n));
    if (rets.length === 0) return null;

    const wins = rets.filter((n: number) => n > 0);
    const losses = rets.filter((n: number) => n < 0);
    const avgW = wins.length > 0 ? wins.reduce((a: number, b: number) => a + b, 0) / wins.length : 0;
    const avgL =
      losses.length > 0 ? Math.abs(losses.reduce((a: number, b: number) => a + b, 0) / losses.length) : 0;
    const dates = data.map((r: any) => r.entry_date).filter(Boolean).sort();
    const period =
      dates.length >= 2
        ? `${dates[0].slice(0, 7)}~${dates[dates.length - 1].slice(0, 7)} (${rets.length}건)`
        : `청산 ${rets.length}건`;

    return {
      count: rets.length,
      winRate: `${((wins.length / rets.length) * 100).toFixed(1)}%`,
      payoff: avgL > 0 ? `${(avgW / avgL).toFixed(2)} : 1` : '-',
      period,
    };
  } catch {
    return null;
  }
}

export default async function DeepAlgoPage() {
  const [initialClosedStats, initialMarketHealth] = await Promise.all([
    fetchClosedSignalStats(),
    fetchMarketHealth(2500),
  ]);

  return (
    <HomeLandingClient
      initialClosedStats={initialClosedStats}
      initialMarketHealth={initialMarketHealth}
    />
  );
}
