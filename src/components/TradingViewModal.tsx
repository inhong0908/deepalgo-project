'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, ExternalLink, Info, Loader2, ShieldCheck, X } from 'lucide-react';

export interface ChartModalStock {
  ticker: string;
  companyName?: string;
  curPrice?: number;
  entryPrice?: number;
  stopLoss?: number | null;
  exitPrice?: number | null;
  chandelierExit?: number | null;
  chandelierArmed?: boolean;
  activationPrice?: number | null;
  profitFloorStop?: number | null;
  tp1Target?: number | null;
  tp2Target?: number | null;
  isDip?: boolean;
  returnPct?: number | null;
  statusLabel?: string;
}

function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return '';
  const at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const k = 0.18;
    const c1x = Math.round((p1[0] + (p2[0] - p0[0]) * k) * 10) / 10;
    const c1y = Math.round((p1[1] + (p2[1] - p0[1]) * k) * 10) / 10;
    const c2x = Math.round((p2[0] - (p3[0] - p1[0]) * k) * 10) / 10;
    const c2y = Math.round((p2[1] - (p3[1] - p1[1]) * k) * 10) / 10;
    d += `C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

interface OhlcBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TradingViewModalProps {
  stock: ChartModalStock | null;
  onClose: () => void;
}

const RANGES: { id: '1w' | '1m' | '3m' | '6m' | '1y'; label: string }[] = [
  { id: '1w', label: '1주' },
  { id: '1m', label: '1개월' },
  { id: '3m', label: '3개월' },
  { id: '6m', label: '6개월' },
  { id: '1y', label: '1년' },
];

/**
 * 딥알고 웜 아이보리·에메랄드 자체 차트 + TradingView 공식 교차검증 듀얼 모달.
 * 자체 차트 데이터 조회 실패 시 자동으로 TradingView 공식 위젯으로 전환된다.
 */
export default function TradingViewModal({ stock, onClose }: TradingViewModalProps) {
  const [viewMode, setViewMode] = useState<'deepalgo' | 'tradingview'>('deepalgo');
  const [range, setRange] = useState<'1w' | '1m' | '3m' | '6m' | '1y'>('3m');
  const [metric, setMetric] = useState<'price' | 'pct'>('price');
  const [tvInterval, setTvInterval] = useState<'D' | 'W' | '60'>('D');

  const [bars, setBars] = useState<OhlcBar[]>([]);
  const [syncedPrice, setSyncedPrice] = useState<number | null>(null);
  const [loadingChart, setLoadingChart] = useState<boolean>(false);
  const [autoFallbackMsg, setAutoFallbackMsg] = useState<string>('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // 모달이 열리거나 종목/기간이 바뀔 때 자체 차트 데이터 조회
  useEffect(() => {
    if (!stock?.ticker) return;
    let cancelled = false;
    setLoadingChart(true);
    setAutoFallbackMsg('');
    setHoveredIdx(null);

    fetch(`/api/stock-chart?ticker=${encodeURIComponent(stock.ticker)}&range=${range}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.success && Array.isArray(json.bars) && json.bars.length >= 2) {
          setBars(json.bars);
          if (typeof json.curPrice === 'number' && json.curPrice > 0) {
            setSyncedPrice(json.curPrice);
          }
        } else {
          setBars([]);
          setViewMode('tradingview');
          setAutoFallbackMsg('자체 차트 데이터를 불러오지 못해 TradingView 공식 차트로 전환했습니다.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setBars([]);
        setViewMode('tradingview');
        setAutoFallbackMsg('시세 서버 응답 지연으로 TradingView 공식 차트로 전환했습니다.');
      })
      .finally(() => {
        if (!cancelled) setLoadingChart(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stock?.ticker, range]);

  // 종목이 바뀔 때는 다시 깔끔한 딥알고 기본 차트부터 시작
  useEffect(() => {
    if (stock?.ticker) {
      setViewMode('deepalgo');
      setMetric('price');
      setAutoFallbackMsg('');
    }
  }, [stock?.ticker]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const chartSvg = useMemo(() => {
    if (!bars || bars.length < 2) return null;

    const baseClose = bars[0].close;
    const values = bars.map((b) =>
      metric === 'price' ? b.close : baseClose > 0 ? ((b.close - baseClose) / baseClose) * 100 : 0
    );

    const refVals: number[] = [...values];
    const toMetric = (p: number) =>
      metric === 'price' ? p : baseClose > 0 ? ((p - baseClose) / baseClose) * 100 : 0;

    if (stock?.entryPrice && stock.entryPrice > 0) refVals.push(toMetric(stock.entryPrice));
    if (stock?.stopLoss && stock.stopLoss > 0) refVals.push(toMetric(stock.stopLoss));
    if (stock?.exitPrice && stock.exitPrice > 0) refVals.push(toMetric(stock.exitPrice));
    if (stock?.chandelierArmed && stock?.chandelierExit && stock.chandelierExit > 0) {
      refVals.push(toMetric(stock.chandelierExit));
    }
    if (stock?.tp1Target && stock.tp1Target > 0) refVals.push(toMetric(stock.tp1Target));

    const rawMin = Math.min(...refVals);
    const rawMax = Math.max(...refVals);
    const padSpan = Math.max(0.01, (rawMax - rawMin) * 0.1);
    const minVal = rawMin - padSpan;
    const maxVal = rawMax + padSpan;
    const span = Math.max(1e-6, maxVal - minVal);

    const w = 780;
    const h = 340;
    const padLeft = 68;
    const padRight = 18;
    const padTop = 20;
    const padBottom = 64; // 아래쪽 거래량 막대 + X축 날짜 여유 공간
    const plotBottom = h - padBottom;

    const toY = (v: number) =>
      Math.round((plotBottom - ((v - minVal) / span) * (plotBottom - padTop)) * 10) / 10;

    const coords: [number, number][] = bars.map((_, i) => {
      const x = padLeft + (i / (bars.length - 1)) * (w - padLeft - padRight);
      return [Math.round(x * 10) / 10, toY(values[i])];
    });

    const linePath = smoothPath(coords);
    const areaPath = `${linePath} L${coords[coords.length - 1][0]},${plotBottom} L${coords[0][0]},${plotBottom} Z`;

    const maxVol = Math.max(1, ...bars.map((b) => b.volume));
    const volBars = bars.map((b, i) => {
      const barH = Math.max(1, Math.round((b.volume / maxVol) * 28));
      return {
        x: coords[i][0] - 2.5,
        y: plotBottom + 28 - barH,
        h: barH,
        isUp: i === 0 ? b.close >= b.open : b.close >= bars[i - 1].close,
      };
    });

    const fmtY = (v: number) =>
      metric === 'price'
        ? `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

    const yTicks = [
      { y: padTop, text: fmtY(maxVal) },
      { y: (padTop + plotBottom) / 2, text: fmtY((maxVal + minVal) / 2) },
      { y: plotBottom, text: fmtY(minVal) },
    ];

    const labelIdxs =
      bars.length <= 4
        ? bars.map((_, i) => i)
        : [0, Math.floor((bars.length - 1) / 3), Math.floor(((bars.length - 1) * 2) / 3), bars.length - 1];
    const xTicks = Array.from(new Set(labelIdxs)).map((idx, pos, arr) => ({
      x: coords[idx][0],
      label: bars[idx].date.slice(5),
      anchor: (pos === 0 ? 'start' : pos === arr.length - 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end',
    }));

    const refLines: { y: number; label: string; color: string }[] = [];
    if (stock?.entryPrice && stock.entryPrice > 0) {
      refLines.push({
        y: toY(toMetric(stock.entryPrice)),
        label: `진입 $${stock.entryPrice.toFixed(2)}`,
        color: '#57534E',
      });
    }
    if (stock?.exitPrice && stock.exitPrice > 0) {
      refLines.push({
        y: toY(toMetric(stock.exitPrice)),
        label: `청산 $${stock.exitPrice.toFixed(2)}`,
        color: '#0D9488',
      });
    } else if (stock?.stopLoss && stock.stopLoss > 0) {
      refLines.push({
        y: toY(toMetric(stock.stopLoss)),
        label: `손절 $${stock.stopLoss.toFixed(2)}`,
        color: '#E11D48',
      });
    }

    if (stock?.tp1Target && stock.tp1Target > 0) {
      refLines.push({
        y: toY(toMetric(stock.tp1Target)),
        label: `1차목표 $${stock.tp1Target.toFixed(2)}`,
        color: '#059669',
      });
    } else if (stock?.chandelierArmed && stock?.chandelierExit && stock.chandelierExit > 0) {
      refLines.push({
        y: toY(toMetric(stock.chandelierExit)),
        label: `추적익절(-4N) $${stock.chandelierExit.toFixed(2)}`,
        color: '#059669',
      });
    }

    const periodPct = baseClose > 0 ? ((bars[bars.length - 1].close - baseClose) / baseClose) * 100 : 0;

    return {
      w,
      h,
      padLeft,
      padRight,
      padTop,
      plotBottom,
      coords,
      values,
      linePath,
      areaPath,
      volBars,
      yTicks,
      xTicks,
      refLines,
      periodPct,
    };
  }, [bars, metric, stock?.entryPrice, stock?.stopLoss, stock?.exitPrice, stock?.chandelierArmed, stock?.chandelierExit, stock?.tp1Target]);

  if (!stock) return null;

  const isGain = (stock.returnPct ?? 0) >= 0;
  const effectiveCurPrice = syncedPrice ?? stock.curPrice;
  const entryP = stock.entryPrice || 0;
  const stopP = stock.stopLoss || 0;
  const stopDistPct =
    effectiveCurPrice && effectiveCurPrice > 0 && stopP > 0
      ? ((effectiveCurPrice - stopP) / effectiveCurPrice) * 100
      : null;
  const activationP =
    stock.activationPrice || (entryP > 0 && !stock.isDip ? Math.round(entryP * 1.08 * 100) / 100 : 0);
  const distToActivationPct =
    effectiveCurPrice && effectiveCurPrice > 0 && activationP > 0
      ? ((activationP - effectiveCurPrice) / effectiveCurPrice) * 100
      : null;
  const profitFloorP =
    stock.profitFloorStop || (entryP > 0 && !stock.isDip ? Math.round(entryP * 1.01 * 100) / 100 : 0);
  const distToTp1Pct =
    effectiveCurPrice && effectiveCurPrice > 0 && stock.tp1Target && stock.tp1Target > 0
      ? ((stock.tp1Target - effectiveCurPrice) / effectiveCurPrice) * 100
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[86vh] max-h-[760px] rounded-3xl border border-[#E8E2D8] bg-[#FBF9F5] text-[#1C1917] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-[#E8E2D8] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 font-mono font-black text-xs shrink-0">
              {stock.ticker.slice(0, 4)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black font-mono text-[#1C1917]">
                  {stock.ticker}
                </h3>
                {effectiveCurPrice ? (
                  <span className="text-sm font-mono font-extrabold text-[#1C1917]">
                    ${effectiveCurPrice.toFixed(2)}
                  </span>
                ) : null}
                {stock.statusLabel && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {stock.statusLabel}
                  </span>
                )}
                {stock.returnPct !== undefined && stock.returnPct !== null && (
                  <span
                    className={`text-xs font-mono font-extrabold ${
                      isGain ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {stock.returnPct > 0 ? '+' : ''}
                    {stock.returnPct.toFixed(2)}%
                  </span>
                )}
              </div>
              {stock.companyName && (
                <p className="text-xs text-[#78716C] truncate">{stock.companyName}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Dual Chart Mode Switch */}
            <div className="flex items-center p-0.5 rounded-xl border border-[#DFD7C7] bg-[#F5EFE6] text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  if (bars.length >= 2) setViewMode('deepalgo');
                }}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'deepalgo'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                딥알고 차트
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tradingview')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'tradingview'
                    ? 'bg-[#1C1917] text-white shadow-xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                TradingView 공식
              </button>
            </div>

            <a
              href={`https://finance.yahoo.com/quote/${encodeURIComponent(stock.ticker)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-xs font-semibold text-[#57534E] transition"
            >
              <span>Yahoo</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-[#57534E] hover:text-[#1C1917] transition cursor-pointer"
              title="닫기 (ESC)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Toolbar */}
        <div className="px-5 sm:px-6 py-2.5 bg-[#FAF7F2] border-b border-[#E8E2D8] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Reference Price Summary Badges */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            {stock.entryPrice ? (
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E2D8] text-[#57534E]">
                매수가 <strong className="text-[#1C1917]">${stock.entryPrice.toFixed(2)}</strong>
              </span>
            ) : null}
            {effectiveCurPrice ? (
              <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E8E2D8] text-[#57534E]">
                현재가 <strong className="text-emerald-700">${effectiveCurPrice.toFixed(2)}</strong>
              </span>
            ) : null}
            {stock.exitPrice ? (
              <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800">
                청산가 <strong>${stock.exitPrice.toFixed(2)}</strong>
              </span>
            ) : stock.stopLoss ? (
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                손절가 <strong>${stock.stopLoss.toFixed(2)}</strong>
                {stopDistPct !== null && (
                  <span className="ml-1 text-[10px] opacity-85">
                    ({stopDistPct >= 0 ? `-${stopDistPct.toFixed(1)}% 남음` : `+${Math.abs(stopDistPct).toFixed(1)}% 이탈`})
                  </span>
                )}
              </span>
            ) : null}
            {stock.tp1Target && stock.tp1Target > 0 ? (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
                1차 목표 <strong>${stock.tp1Target.toFixed(2)}</strong>
                {distToTp1Pct !== null && (
                  <span className="ml-1 text-[10px]">
                    ({distToTp1Pct >= 0 ? `+${distToTp1Pct.toFixed(1)}% 남음` : '도달'})
                  </span>
                )}
                {stock.tp2Target && stock.tp2Target > 0 ? ` · 2차 $${stock.tp2Target.toFixed(2)}` : ''}
              </span>
            ) : !stock.exitPrice && !stock.isDip && entryP > 0 ? (
              stock.chandelierArmed ? (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                  +8% 활성화 완료 (방어 ${profitFloorP.toFixed(2)}
                  {stock.chandelierExit ? ` · -4N $${stock.chandelierExit.toFixed(2)}` : ''})
                </span>
              ) : activationP > 0 ? (
                <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800">
                  +8% 활성화까지{' '}
                  <strong>
                    {distToActivationPct !== null
                      ? distToActivationPct >= 0
                        ? `+${distToActivationPct.toFixed(1)}% 남음`
                        : `${distToActivationPct.toFixed(1)}%`
                      : ''}
                  </strong>{' '}
                  (${activationP.toFixed(2)})
                </span>
              ) : null
            ) : null}
          </div>

          {viewMode === 'deepalgo' ? (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center p-0.5 rounded-lg border border-[#E8E2D8] bg-white text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setMetric('price')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    metric === 'price' ? 'bg-emerald-600 text-white' : 'text-[#57534E]'
                  }`}
                >
                  가격($)
                </button>
                <button
                  type="button"
                  onClick={() => setMetric('pct')}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    metric === 'pct' ? 'bg-emerald-600 text-white' : 'text-[#57534E]'
                  }`}
                >
                  등락률(%)
                </button>
              </div>
              <div className="flex items-center p-0.5 rounded-lg border border-[#E8E2D8] bg-white text-[11px] font-semibold">
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRange(r.id)}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      range === r.id ? 'bg-emerald-600 text-white' : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center p-0.5 rounded-lg border border-[#E8E2D8] bg-white text-[11px] font-semibold">
              {[
                { id: 'D', label: '일봉' },
                { id: 'W', label: '주봉' },
                { id: '60', label: '60분' },
              ].map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTvInterval(tf.id as 'D' | 'W' | '60')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    tvInterval === tf.id ? 'bg-[#1C1917] text-white' : 'text-[#57534E]'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {autoFallbackMsg && (
          <div className="px-5 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-[11px] font-semibold">
            {autoFallbackMsg}
          </div>
        )}

        {/* Chart Area */}
        {viewMode === 'deepalgo' ? (
          <div key="deepalgo-panel" className="flex-1 w-full min-h-0 p-4 sm:p-6 bg-white flex flex-col justify-center relative">
            {loadingChart ? (
              <div className="flex flex-col items-center justify-center gap-2 text-xs text-[#78716C]">
                <Loader2 className="w-7 h-7 text-emerald-600 animate-spin" />
                <span>실시간 일봉 시세 확인 중...</span>
              </div>
            ) : chartSvg ? (
              <div className="w-full h-full flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-[#78716C] font-mono">
                    {bars[0].date} ~ {bars[bars.length - 1].date} ({bars.length}거래일)
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      chartSvg.periodPct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    기간 변동: {chartSvg.periodPct >= 0 ? '+' : ''}
                    {chartSvg.periodPct.toFixed(2)}%
                  </span>
                </div>

                <svg
                  viewBox={`0 0 ${chartSvg.w} ${chartSvg.h}`}
                  className="w-full flex-1 min-h-0 overflow-visible select-none"
                >
                  <defs>
                    <linearGradient id="deepalgoModalArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Y-axis ticks & dashed grid */}
                  {chartSvg.yTicks.map((t, idx) => (
                    <g key={idx}>
                      <line
                        x1={chartSvg.padLeft}
                        x2={chartSvg.w - chartSvg.padRight}
                        y1={t.y}
                        y2={t.y}
                        stroke={idx === chartSvg.yTicks.length - 1 ? '#D6CFC2' : '#EFE9DF'}
                        strokeDasharray={idx === chartSvg.yTicks.length - 1 ? undefined : '3 3'}
                      />
                      <text
                        x={chartSvg.padLeft - 8}
                        y={t.y + 3.5}
                        textAnchor="end"
                        fill="#78716C"
                        fontSize="11"
                        fontFamily="monospace"
                      >
                        {t.text}
                      </text>
                    </g>
                  ))}

                  {/* Reference lines (Entry, Stop-Loss, Exit) */}
                  {chartSvg.refLines.map((rl, idx) => (
                    <g key={idx}>
                      <line
                        x1={chartSvg.padLeft}
                        x2={chartSvg.w - chartSvg.padRight}
                        y1={rl.y}
                        y2={rl.y}
                        stroke={rl.color}
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={chartSvg.padLeft + 6}
                        y={rl.y - 4}
                        fill={rl.color}
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="monospace"
                      >
                        {rl.label}
                      </text>
                    </g>
                  ))}

                  {/* Volume bars underneath */}
                  {chartSvg.volBars.map((vb, idx) => (
                    <rect
                      key={idx}
                      x={vb.x}
                      y={vb.y}
                      width={5}
                      height={vb.h}
                      rx={1}
                      fill={vb.isUp ? '#A7F3D0' : '#FECDD3'}
                      opacity="0.85"
                    />
                  ))}

                  <path d={chartSvg.areaPath} fill="url(#deepalgoModalArea)" />
                  <path
                    d={chartSvg.linePath}
                    fill="none"
                    stroke="#059669"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {hoveredIdx !== null && chartSvg.coords[hoveredIdx] && (
                    <line
                      x1={chartSvg.coords[hoveredIdx][0]}
                      x2={chartSvg.coords[hoveredIdx][0]}
                      y1={chartSvg.padTop}
                      y2={chartSvg.plotBottom}
                      stroke="#059669"
                      strokeOpacity="0.4"
                      strokeDasharray="3 3"
                    />
                  )}

                  {chartSvg.coords.map((pt, i) => {
                    const active = hoveredIdx === i;
                    return (
                      <g key={i}>
                        {(active || i === chartSvg.coords.length - 1) && (
                          <circle
                            cx={pt[0]}
                            cy={pt[1]}
                            r={active ? 5.5 : 4}
                            fill="#059669"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                        )}
                        <rect
                          x={pt[0] - (chartSvg.w - chartSvg.padLeft - chartSvg.padRight) / (bars.length * 2)}
                          y={chartSvg.padTop}
                          width={Math.max(8, (chartSvg.w - chartSvg.padLeft - chartSvg.padRight) / bars.length)}
                          height={chartSvg.plotBottom - chartSvg.padTop}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoveredIdx(i)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onClick={() => setHoveredIdx(hoveredIdx === i ? null : i)}
                        />
                      </g>
                    );
                  })}

                  {hoveredIdx !== null && chartSvg.coords[hoveredIdx] && bars[hoveredIdx] && (() => {
                    const [cx, cy] = chartSvg.coords[hoveredIdx];
                    const bar = bars[hoveredIdx];
                    const val = chartSvg.values[hoveredIdx];
                    const txt =
                      metric === 'price'
                        ? `$${bar.close.toFixed(2)}`
                        : `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`;
                    const boxW = 148;
                    const boxH = 44;
                    const boxX = Math.min(Math.max(cx - boxW / 2, chartSvg.padLeft), chartSvg.w - chartSvg.padRight - boxW);
                    const boxY = cy > 70 ? cy - boxH - 12 : cy + 12;
                    return (
                      <g pointerEvents="none">
                        <rect x={boxX} y={boxY} width={boxW} height={boxH} rx={8} fill="#1C1917" fillOpacity="0.95" />
                        <text x={boxX + boxW / 2} y={boxY + 16} textAnchor="middle" fill="#D6CFC2" fontSize="10" fontFamily="monospace">
                          {bar.date}
                        </text>
                        <text x={boxX + boxW / 2} y={boxY + 34} textAnchor="middle" fill="#34D399" fontSize="12" fontWeight="700" fontFamily="monospace">
                          {txt}
                        </text>
                      </g>
                    );
                  })()}

                  {/* X-axis labels */}
                  {chartSvg.xTicks.map((xt, idx) => (
                    <text
                      key={idx}
                      x={xt.x}
                      y={chartSvg.plotBottom + 46}
                      textAnchor={xt.anchor}
                      fill="#78716C"
                      fontSize="11"
                      fontFamily="monospace"
                    >
                      {xt.label}
                    </text>
                  ))}
                </svg>
              </div>
            ) : (
              <div className="text-center text-xs text-[#78716C]">
                차트 데이터를 불러오는 중입니다. 우측 상단 [TradingView 공식] 버튼으로도 바로 확인하실 수 있습니다.
              </div>
            )}
          </div>
        ) : (
          <div key="tradingview-panel" className="flex-1 w-full min-h-0 relative bg-white">
            <iframe
              key={`${stock.ticker}-${tvInterval}`}
              title={`${stock.ticker} TradingView Chart`}
              src={`https://s.tradingview.com/widgetembed/?frameElementId=deepalgo_tv_chart&symbol=${encodeURIComponent(
                stock.ticker
              )}&interval=${tvInterval}&hidesidetoolbar=1&symboledit=0&saveimage=1&toolbarbg=FBF9F5&theme=light&style=1&timezone=Asia%2FSeoul&withdateranges=1&locale=kr`}
              className="w-full h-full border-0"
              allowFullScreen
            />
          </div>
        )}

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3 bg-[#F5EFE6] border-t border-[#E8E2D8] flex items-center justify-between gap-3 text-xs text-[#57534E] shrink-0">
          <div className="flex items-center gap-1.5">
            {viewMode === 'deepalgo' ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-emerald-700 shrink-0" />
            )}
            <span className="text-[11px] sm:text-xs flex items-center gap-1">
              <BarChart3 className="w-3 h-3 text-emerald-600 hidden sm:inline" />
              {viewMode === 'deepalgo'
                ? '공식 실시간 시세와 동기화된 딥알고 일봉 차트입니다. 우측 상단에서 TradingView 공식 차트와 언제든 교차 확인 가능합니다.'
                : 'TradingView 공식 위젯: 마우스 휠 확대/축소 및 지표 추가가 가능합니다.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-white font-bold text-xs transition cursor-pointer shrink-0"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
