'use client';

import React, { useEffect, useState } from 'react';
import { Activity, ShieldAlert, TrendingUp } from 'lucide-react';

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

interface MarketThermometerProps {
  variant?: 'banner' | 'compact';
  initialData?: MarketHealthData | null;
  onLoaded?: (data: MarketHealthData) => void;
}

/**
 * S&P 500(SPY) 200일 평균선 기반 시장 온도계 위젯.
 */
export default function MarketThermometer({
  variant = 'banner',
  initialData = null,
  onLoaded,
}: MarketThermometerProps) {
  const [data, setData] = useState<MarketHealthData | null>(initialData);

  useEffect(() => {
    if (initialData?.success) {
      onLoaded?.(initialData);
      return;
    }
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/market-health');
        if (!res.ok) return;
        const json: MarketHealthData = await res.json();
        if (!cancelled && json?.success) {
          setData(json);
          onLoaded?.(json);
        }
      } catch {
        // Silent fallback so UI stays resilient
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [initialData]);

  if (!data) {
    if (variant === 'compact') {
      return (
        <div className="px-4 py-3 rounded-2xl border border-[#E8E2D8] bg-white flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
            <span className="font-bold text-[#1C1917]">미국 시장 온도계 · S&amp;P 500 실시간 분석 중...</span>
          </div>
          <div className="h-3.5 w-36 rounded-md bg-[#EFE9DF] animate-pulse" />
        </div>
      );
    }

    return (
      <div className="p-4 sm:p-5 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5 text-emerald-600 animate-pulse" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#1C1917]">실시간 미국 시장 온도계 분석 중...</span>
              <span className="h-4 w-20 rounded-full bg-[#EFE9DF] animate-pulse" />
            </div>
            <div className="h-3 w-56 sm:w-80 rounded bg-[#F5EFE6] animate-pulse" />
          </div>
        </div>
        <div className="flex sm:flex-col items-end gap-1.5">
          <div className="h-3.5 w-28 rounded bg-[#EFE9DF] animate-pulse" />
          <div className="h-3 w-24 rounded bg-[#F5EFE6] animate-pulse" />
        </div>
      </div>
    );
  }

  const isBull = data.regime === 'bull';

  if (variant === 'compact') {
    return (
      <div
        className={`px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs ${
          isBull
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
            : 'border-amber-200 bg-amber-50/80 text-amber-950'
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              isBull ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500 animate-pulse'
            }`}
          />
          <span className="font-extrabold">미국 시장 온도계:</span>
          <span
            className={`font-bold px-2 py-0.5 rounded-full border ${
              isBull
                ? 'bg-white text-emerald-700 border-emerald-200'
                : 'bg-white text-amber-800 border-amber-200'
            }`}
          >
            {data.statusLabel}
          </span>
          <span className="hidden sm:inline text-[#57534E]">{data.summary}</span>
        </div>
        <div className="font-mono text-[11px] font-semibold text-[#57534E]">
          SPY ${data.spyPrice.toFixed(2)} · 200일선(${data.ma200.toFixed(2)}) 대비{' '}
          <strong className={isBull ? 'text-emerald-700' : 'text-amber-700'}>
            {data.diffPct >= 0 ? '+' : ''}
            {data.diffPct.toFixed(2)}%
          </strong>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isBull
          ? 'border-emerald-200 bg-white'
          : 'border-amber-200 bg-amber-50/40'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
            isBull
              ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
              : 'bg-amber-50 text-amber-600 border-amber-200'
          }`}
        >
          {isBull ? <TrendingUp className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#78716C] flex items-center gap-1">
              <Activity className="w-3.5 h-3.5" />
              실시간 미국 시장 온도계
            </span>
            <span
              className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                isBull
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {data.statusLabel}
            </span>
          </div>
          <p className="text-xs text-[#57534E] break-keep">{data.summary}</p>
        </div>
      </div>

      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E8E2D8] font-mono text-xs">
        <div className="text-[#1C1917] font-bold">
          SPY ${data.spyPrice.toFixed(2)}{' '}
          <span className="text-[#78716C] font-normal text-[11px]">
            (기준 {data.lastBarDate})
          </span>
        </div>
        <div className={isBull ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
          200일선 대비 {data.diffPct >= 0 ? '+' : ''}
          {data.diffPct.toFixed(2)}%
        </div>
      </div>
    </div>
  );
}
