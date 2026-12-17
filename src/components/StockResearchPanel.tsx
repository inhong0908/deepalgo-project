'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Loader2,
  Search,
  TrendingUp,
} from 'lucide-react';
import { StockCatalogItem } from '@/lib/stockNames';

interface StockResearchData {
  success: boolean;
  ticker: string;
  companyName: string;
  lastBarDate: string;
  curPrice: number;
  dayChangePct: number;
  ma50: number;
  ma200: number | null;
  distMa50Pct: number;
  distMa200Pct: number | null;
  trendLabel: string;
  trendTone: 'bull' | 'neutral' | 'bear';
  high52w: number;
  low52w: number;
  fromHigh52wPct: number;
  posIn52wPct: number;
  atr20: number;
  atrPct: number;
  volRatio: number;
  ret60Pct: number;
  spyRet60Pct: number;
  rsVsSpy60: number;
  recentCloses: { date: string; close: number }[];
}

const QUICK_TICKERS = [
  { symbol: 'NVDA', label: 'NVDA 엔비디아' },
  { symbol: 'AAPL', label: 'AAPL 애플' },
  { symbol: 'TSLA', label: 'TSLA 테슬라' },
  { symbol: 'PLTR', label: 'PLTR 팔란티어' },
  { symbol: 'SPY', label: 'SPY S&P500' },
  { symbol: 'QQQ', label: 'QQQ 나스닥100' },
];

function smoothSparkPath(pts: [number, number][]): string {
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

export default function StockResearchPanel() {
  const [query, setQuery] = useState('NVDA');
  const [suggestions, setSuggestions] = useState<StockCatalogItem[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<StockResearchData | null>(null);

  async function fetchResearch(symbol: string) {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/stock-research?ticker=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error || '종목 데이터를 조회할 수 없습니다.');
        return;
      }
      setData(json);
    } catch {
      setError('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchResearch('NVDA');
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/ticker-search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.results)) {
            setSuggestions(json.results);
          }
        }
      } catch {
        // ignore autocomplete errors
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const sparkline = useMemo(() => {
    if (!data?.recentCloses || data.recentCloses.length < 2) return null;
    const pts = data.recentCloses;
    const w = 520;
    const h = 110;
    const padX = 8;
    const padY = 12;
    const vals = pts.map((p) => p.close);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1e-6, maxV - minV);
    const coords = pts.map((p, i) => {
      const x = padX + (i / (pts.length - 1)) * (w - padX * 2);
      const y = h - padY - ((p.close - minV) / span) * (h - padY * 2);
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number];
    });
    const linePath = smoothSparkPath(coords);
    const areaPath = `${linePath} L${coords[coords.length - 1][0]},${h - padY} L${coords[0][0]},${h - padY} Z`;
    return { linePath, areaPath, last: coords[coords.length - 1], startDate: pts[0].date.slice(5), endDate: pts[pts.length - 1].date.slice(5) };
  }, [data]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (/[가-힣]/.test(trimmed) && suggestions.length > 0) {
      const pick = suggestions[0];
      setQuery(pick.symbol);
      setShowDropdown(false);
      fetchResearch(pick.symbol);
      return;
    }
    setShowDropdown(false);
    fetchResearch(trimmed);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 sm:py-12 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-800">
          <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
          <span>미국 주식 정량 리서치 검색기</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C1917] break-keep">
          종목별 추세 · 변동성 · 상대강도 즉시 조회
        </h2>
        <p className="text-xs sm:text-sm text-[#57534E] break-keep">
          영문 티커나 한글 종목명을 입력하면 50·200일 이동평균선, 52주 위치, 일평균 변동성(ATR%), 시장(SPY) 대비 강도를 한눈에 계산해 줍니다.
        </p>
      </div>

      {/* Search Card */}
      <div className="p-5 sm:p-6 rounded-3xl border border-[#E8E2D8] bg-white shadow-sm space-y-4">
        <form onSubmit={handleSubmit} className="relative flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoComplete="off"
              placeholder="영문 티커 또는 한글 종목명 입력 (NASDAQ · NYSE · ETF 전체 검색)"
              value={query}
              onFocus={() => setShowDropdown(query.trim().length > 0)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 160)}
              onChange={(e) => {
                const v = e.target.value.replace(/[a-z]/g, (c) => c.toUpperCase());
                setQuery(v);
                setShowDropdown(v.trim().length > 0);
              }}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#DFD7C7] bg-[#FBF9F5] text-sm font-medium text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-emerald-600 transition"
            />
            {showDropdown && query.trim().length > 0 && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-[#E8E2D8] rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-[#F5EFE6]">
                {suggestions.map((opt) => (
                  <button
                    key={opt.symbol}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setQuery(opt.symbol);
                      setShowDropdown(false);
                      fetchResearch(opt.symbol);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-emerald-50/70 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-extrabold text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        {opt.symbol}
                      </span>
                      <span className="text-xs font-semibold text-[#1C1917] truncate">
                        {opt.koName ? `${opt.koName} · ${opt.name}` : opt.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-[#78716C] shrink-0">{opt.exchange}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition shadow-md cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5 shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>정량 분석 조회</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#78716C] mr-1">인기 종목:</span>
          {QUICK_TICKERS.map((q) => (
            <button
              key={q.symbol}
              type="button"
              onClick={() => {
                setQuery(q.symbol);
                setShowDropdown(false);
                fetchResearch(q.symbol);
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                data?.ticker === q.symbol
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-[#FAF7F2] text-[#57534E] border-[#E8E2D8] hover:bg-[#F5EFE6]'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Research Result */}
      {data && (
        <div className="p-6 sm:p-8 rounded-3xl border border-[#E8E2D8] bg-white shadow-sm space-y-6">
          {/* Header & Price */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E8E2D8]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-2xl font-black font-mono text-[#1C1917]">{data.ticker}</span>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    data.trendTone === 'bull'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : data.trendTone === 'bear'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {data.trendLabel}
                </span>
                {data.atrPct > 0 && data.atrPct < 0.6 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    초저변동성 (M&amp;A 가격고정 유의)
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm font-medium text-[#57534E]">{data.companyName}</p>
            </div>

            <div className="flex items-baseline gap-2.5 font-mono">
              <span className="text-3xl font-black text-[#1C1917]">${data.curPrice.toFixed(2)}</span>
              <span
                className={`text-sm font-bold ${
                  data.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {data.dayChangePct >= 0 ? '+' : ''}
                {data.dayChangePct.toFixed(2)}%
              </span>
              <span className="text-[11px] text-[#78716C]">({data.lastBarDate} 종가 기준)</span>
            </div>
          </div>

          {/* 60-Day Sparkline */}
          {sparkline && (
            <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#E8E2D8] space-y-2">
              <div className="flex items-center justify-between text-xs text-[#78716C]">
                <span className="font-bold text-[#1C1917] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  최근 60거래일 주가 추이
                </span>
                <span className="font-mono">
                  {sparkline.startDate} ~ {sparkline.endDate}
                </span>
              </div>
              <svg viewBox="0 0 520 110" className="w-full h-24 overflow-visible">
                <defs>
                  <linearGradient id="researchSparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={sparkline.areaPath} fill="url(#researchSparkFill)" />
                <path
                  d={sparkline.linePath}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx={sparkline.last[0]}
                  cy={sparkline.last[1]}
                  r="4"
                  fill="#059669"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </svg>
            </div>
          )}

          {/* 4 Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-1.5">
              <div className="text-xs font-semibold text-[#78716C]">이동평균선 이격</div>
              <div className="font-mono text-sm font-black text-[#1C1917]">
                50일선 ${data.ma50.toFixed(2)} ({data.distMa50Pct >= 0 ? '+' : ''}
                {data.distMa50Pct.toFixed(1)}%)
              </div>
              <div className="text-xs font-mono text-[#57534E]">
                {data.ma200 !== null && data.distMa200Pct !== null
                  ? `200일선 $${data.ma200.toFixed(2)} (${data.distMa200Pct >= 0 ? '+' : ''}${data.distMa200Pct.toFixed(1)}%)`
                  : '200일선 산출 데이터 부족'}
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#78716C]">52주 가격 위치</span>
                <span className="font-mono font-bold text-[#1C1917]">
                  고점 대비 {data.fromHigh52wPct.toFixed(1)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#E8E2D8] overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{ width: `${data.posIn52wPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-[#78716C]">
                <span>저 ${data.low52w.toFixed(2)}</span>
                <span>고 ${data.high52w.toFixed(2)}</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-1.5">
              <div className="text-xs font-semibold text-[#78716C] flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-emerald-600" />
                <span>20일 일평균 변동성 (ATR)</span>
              </div>
              <div className="font-mono text-lg font-black text-[#1C1917]">
                ${data.atr20.toFixed(2)}{' '}
                <span className="text-sm text-emerald-700">({data.atrPct.toFixed(2)}%)</span>
              </div>
              <div className="text-xs font-mono text-[#57534E]">
                직전일 거래량: 20일 평균 대비 {data.volRatio.toFixed(2)}배
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-1.5">
              <div className="text-xs font-semibold text-[#78716C]">시장(SPY) 대비 60일 강도</div>
              <div
                className={`font-mono text-lg font-black ${
                  data.rsVsSpy60 >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {data.rsVsSpy60 >= 0 ? '+' : ''}
                {data.rsVsSpy60.toFixed(2)}%p
              </div>
              <div className="text-xs font-mono text-[#57534E]">
                종목 {data.ret60Pct >= 0 ? '+' : ''}
                {data.ret60Pct.toFixed(1)}% vs SPY {data.spyRet60Pct >= 0 ? '+' : ''}
                {data.spyRet60Pct.toFixed(1)}%
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#78716C] text-center pt-1">
            공개 시장 가격 데이터를 기반으로 산출한 객관적 통계 수치이며, 특정 종목의 매수·매도 권유가 아닙니다.
          </p>
        </div>
      )}
    </div>
  );
}
