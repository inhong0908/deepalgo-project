'use client';

import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, TrendingDown, Clock, ShieldCheck, 
  ArrowUpRight, ArrowDownRight, Award, Zap, 
  Filter, Calendar, DollarSign, CheckCircle2, ChevronRight,
  Search,
  Sparkles, AlertCircle, BarChart3, Radio, Lock, History, Wallet
} from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import TradingViewModal, { ChartModalStock } from '@/components/TradingViewModal';

export interface Signal {
  id: string;
  ticker: string;
  company_name: string;
  entry_date: string;
  entry_price: number;
  exit_date: string | null;
  exit_price: number | null;
  return_pct: number | null;
  max_return_pct: number | null;
  stop_loss: number | null;
  take_profit?: number | null;
  status: 'active' | 'closed';
  signal_type: string;
  notes?: string;
  isLockedPreview?: boolean;
}

// 2024~2025 백테스트 기반 대표 공식 포착 사례 (알고리즘 검증용)
const BACKTEST_SIGNALS: Signal[] = [
  {
    id: 'bt-1',
    ticker: 'NVDA',
    company_name: '엔비디아 (NVIDIA Corp)',
    entry_date: '2024-01-08',
    entry_price: 52.25,
    exit_date: '2024-03-25',
    exit_price: 95.00,
    return_pct: 81.82,
    max_return_pct: 95.4,
    stop_loss: 49.80,
    status: 'closed',
    signal_type: '신고가 추세 돌파',
    notes: '역대 최고가 거래량 동반 1차 돌파'
  },
  {
    id: 'bt-2',
    ticker: 'LLY',
    company_name: '일라이릴리 (Eli Lilly)',
    entry_date: '2024-02-05',
    entry_price: 680.00,
    exit_date: '2024-04-18',
    exit_price: 775.50,
    return_pct: 14.04,
    max_return_pct: 18.2,
    stop_loss: 655.00,
    status: 'closed',
    signal_type: '바이오 주도주 돌파',
    notes: '비만치료제 모멘텀 실적 신고가'
  },
  {
    id: 'bt-3',
    ticker: 'SMCI',
    company_name: '슈퍼마이크로 (Super Micro)',
    entry_date: '2024-01-19',
    entry_price: 360.00,
    exit_date: '2024-02-20',
    exit_price: 880.00,
    return_pct: 144.44,
    max_return_pct: 178.0,
    stop_loss: 340.00,
    status: 'closed',
    signal_type: '폭발적 모멘텀 수급 돌파',
    notes: '서버 수주 급증 및 신고가 강력 돌파'
  },
  {
    id: 'bt-4',
    ticker: 'TSLA',
    company_name: '테슬라 (Tesla Inc)',
    entry_date: '2024-04-29',
    entry_price: 194.00,
    exit_date: '2024-05-02',
    exit_price: 186.20,
    return_pct: -4.02,
    max_return_pct: 2.1,
    stop_loss: 186.20,
    status: 'closed',
    signal_type: '돌파 실패 (손절 기준)',
    notes: '기준선 이탈 후 손절 처리 (-4.0% 제한)'
  },
  {
    id: 'bt-5',
    ticker: 'AAPL',
    company_name: '애플 (Apple Inc)',
    entry_date: '2024-06-11',
    entry_price: 207.15,
    exit_date: '2024-07-29',
    exit_price: 218.24,
    return_pct: 5.35,
    max_return_pct: 11.2,
    stop_loss: 198.50,
    status: 'closed',
    signal_type: 'AI 인텔리전스 발표 돌파',
    notes: 'WWDC 발표 후 신고가 박스권 돌파'
  },
  {
    id: 'bt-6',
    ticker: 'META',
    company_name: '메타 (Meta Platforms)',
    entry_date: '2024-02-02',
    entry_price: 474.99,
    exit_date: '2024-04-05',
    exit_price: 527.34,
    return_pct: 11.02,
    max_return_pct: 14.8,
    stop_loss: 455.00,
    status: 'closed',
    signal_type: '어닝 서프라이즈 갭 돌파',
    notes: '실적 발표 후 배당 개시 신고가'
  }
];

interface SignalTrackRecordProps {
  isPaid?: boolean;
  user?: any;
  onOpenCheckout?: () => void;
}

function decodeHtmlEntities(input: string): string {
  return (input || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export default function SignalTrackRecord({
  isPaid = false,
  user = null,
  onOpenCheckout
}: SignalTrackRecordProps) {
  const [liveSignals, setLiveSignals] = useState<Signal[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'take_profit' | 'stop_loss'>('all');
  const [sortBy, setSortBy] = useState<'latest' | 'return_desc' | 'return_asc'>('latest');
  const [signalSearch, setSignalSearch] = useState<string>('');
  const [signalPage, setSignalPage] = useState<number>(1);
  const SIGNAL_PAGE_SIZE = 20;
  const [loading, setLoading] = useState(true);
  const [liveQuotes, setLiveQuotes] = useState<Record<string, { curPrice: number; dayChangePct: number; dayChange: number }>>({});
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [lockedActiveCount, setLockedActiveCount] = useState<number>(0);
  const [lineupTab, setLineupTab] = useState<'breakout' | 'oversold' | 'sector'>('breakout');
  const [chartStock, setChartStock] = useState<ChartModalStock | null>(null);
  const [sectorRows, setSectorRows] = useState<any[]>([]);
  const [oversoldRows, setOversoldRows] = useState<any[]>([]);
  const [oversoldPullbackCount, setOversoldPullbackCount] = useState<number>(0);
  const [oversoldMinDisparity, setOversoldMinDisparity] = useState<number>(-6.0);
  const [lineupLoading, setLineupLoading] = useState<boolean>(false);

  useEffect(() => {
    if (lineupTab === 'sector' && sectorRows.length === 0) {
      setLineupLoading(true);
      fetch('/api/sector-etfs')
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && Array.isArray(j.rows)) setSectorRows(j.rows);
        })
        .catch(() => {})
        .finally(() => setLineupLoading(false));
    } else if (lineupTab === 'oversold' && oversoldRows.length === 0) {
      setLineupLoading(true);
      fetch('/api/oversold-radar')
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && Array.isArray(j.rows)) {
            setOversoldRows(j.rows);
            setOversoldPullbackCount(Number(j.pullbackCount || 0));
            if (typeof j.minDisparityPct === 'number') {
              setOversoldMinDisparity(j.minDisparityPct);
            }
          }
        })
        .catch(() => {})
        .finally(() => setLineupLoading(false));
    }
  }, [lineupTab, sectorRows.length, oversoldRows.length]);

  useEffect(() => {
    async function fetchLiveSignals() {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('algo_signals')
          .select('*')
          .order('entry_date', { ascending: false });

        if (data && !error && data.length > 0) {
          setLiveSignals(data as Signal[]);
        }
        if (!isPaid) {
          const cntRes = await fetch('/api/signals/active-count');
          if (cntRes.ok) {
            const cntJson = await cntRes.json();
            setLockedActiveCount(Number(cntJson?.count || 0));
          }
        } else {
          setLockedActiveCount(0);
        }
      } catch (err) {
        console.warn('Supabase fetch error, fallback to empty live list:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchLiveSignals();
  }, [user?.id, isPaid]);

  // 미국 정규장 실시간 시세 폴링 (10초 주기 자동 갱신)
  useEffect(() => {
    if (liveSignals.length === 0) return;

    const activeTickers = Array.from(new Set(
      liveSignals.filter(s => s.status === 'active').map(s => s.ticker)
    ));

    if (activeTickers.length === 0) return;

    let isMounted = true;

    async function pollQuotes() {
      try {
        const res = await fetch(`/api/quote?tickers=${activeTickers.join(',')}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.quotes && isMounted) {
            setLiveQuotes(data.quotes);
            const now = new Date();
            setLastUpdated(`${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`);
          }
        }
      } catch (err) {
        console.warn('Poll quotes error:', err);
      }
    }

    pollQuotes();
    const interval = setInterval(pollQuotes, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [liveSignals]);

  const breakoutSignals = liveSignals.filter((s) => !String(s.signal_type || '').includes('과매도'));
  const dipSignals = liveSignals.filter((s) => String(s.signal_type || '').includes('과매도'));

  const closedLiveSignals = breakoutSignals.filter((s) => s.status === 'closed');
  const closedReturns = closedLiveSignals
    .map((s) => Number(s.return_pct))
    .filter((n) => Number.isFinite(n));
  const closedCount = closedReturns.length;
  const closedAvgReturn = closedCount > 0
    ? closedReturns.reduce((a, b) => a + b, 0) / closedCount
    : 0;
  const closedWins = closedReturns.filter((r) => r > 0);
  const closedLosses = closedReturns.filter((r) => r < 0);
  const closedWinRate = closedCount > 0 ? (closedWins.length / closedCount) * 100 : 0;
  const avgWinVal = closedWins.length > 0 ? closedWins.reduce((a, b) => a + b, 0) / closedWins.length : 0;
  const avgLossVal = closedLosses.length > 0 ? Math.abs(closedLosses.reduce((a, b) => a + b, 0) / closedLosses.length) : 0;
  const closedPayoff = avgLossVal > 0 ? (avgWinVal / avgLossVal).toFixed(2) : (avgWinVal > 0 ? '∞' : '0.00');
  const worstClosedLoss = closedCount > 0 ? Math.min(...closedReturns) : 0;

  const closedDipSignals = dipSignals.filter((s) => s.status === 'closed');
  const closedDipReturns = closedDipSignals
    .map((s) => Number(s.return_pct))
    .filter((n) => Number.isFinite(n));
  const closedDipWinRate = closedDipReturns.length > 0
    ? (closedDipReturns.filter((r) => r > 0).length / closedDipReturns.length) * 100
    : 0;
  const closedDipAvgRet = closedDipReturns.length > 0
    ? closedDipReturns.reduce((a, b) => a + b, 0) / closedDipReturns.length
    : 0;

  const closedDates = closedLiveSignals
    .map((s) => s.entry_date)
    .filter(Boolean)
    .sort();
  const closedPeriodLabel = closedDates.length >= 2
    ? `${closedDates[0].slice(0, 7)} ~ ${closedDates[closedDates.length - 1].slice(0, 7)} · 청산 ${closedCount}건`
    : `청산 완료 ${closedCount}건 기준`;

  const getEffectiveReturn = (s: Signal): number | null => {
    const livePrice = liveQuotes[s.ticker]?.curPrice;
    if (s.status === 'active' && livePrice && s.entry_price > 0) {
      return Number((((livePrice - s.entry_price) / s.entry_price) * 100).toFixed(2));
    }
    return s.return_pct ?? null;
  };

  const filtered = breakoutSignals
    .filter((s) => {
      if (filter === 'active') return s.status === 'active';
      if (filter === 'take_profit') return s.status === 'closed' && (Number(s.return_pct ?? 0) >= 0);
      if (filter === 'stop_loss') return s.status === 'closed' && (Number(s.return_pct ?? 0) < 0);
      return true;
    })
    .filter((s) => {
      const q = signalSearch.trim().toLowerCase();
      if (!q) return true;
      if (s.isLockedPreview) return false;
      return (
        String(s.ticker || '').toLowerCase().includes(q) ||
        decodeHtmlEntities(String(s.company_name || '')).toLowerCase().includes(q) ||
        String(s.entry_date || '').toLowerCase().includes(q) ||
        String(s.exit_date || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'return_desc') return Number(getEffectiveReturn(b) ?? -9999) - Number(getEffectiveReturn(a) ?? -9999);
      if (sortBy === 'return_asc') return Number(getEffectiveReturn(a) ?? 9999) - Number(getEffectiveReturn(b) ?? 9999);
      return String(b.entry_date || '').localeCompare(String(a.entry_date || ''));
    });

  useEffect(() => {
    setSignalPage(1);
  }, [filter, sortBy, signalSearch]);

  return (
    <div className="w-full max-w-6xl mx-auto px-4 py-16 space-y-12">
      {/* Section Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800">
            <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            <span>공식 알고리즘 시그널 기록</span>
          </div>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-4 leading-tight text-[#1C1917] break-keep">
            딥알고 공식 포착 · 청산 일지
          </h2>
          <p className="max-w-2xl mx-auto text-sm sm:text-base leading-relaxed text-[#57534E] break-keep">
            고정된 규칙에 따라 자동 기록된 실제 포착 및 청산 내역입니다.
            모든 요약 지표는 청산이 완료된(closed) 실제 기록만을 기준으로 산출됩니다.
          </p>

          {/* Strategy Lineup Sub-Tabs */}
          <div className="inline-flex flex-wrap items-center justify-center gap-1.5 mt-6 p-1.5 rounded-2xl border border-[#DFD7C7] bg-[#F5EFE6]">
            {[
              { id: 'breakout', label: '주도주 추세 돌파 (공식 일지)' },
              { id: 'oversold', label: '단기 과매도 반등 (레이더)' },
              { id: 'sector', label: '미국 섹터 ETF 추세' },
            ].map((lt) => (
              <button
                key={lt.id}
                type="button"
                onClick={() => setLineupTab(lt.id as 'breakout' | 'oversold' | 'sector')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  lineupTab === lt.id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-white/60'
                }`}
              >
                {lt.label}
              </button>
            ))}
          </div>
        </div>

        {lineupTab === 'sector' && (
          <div className="space-y-4 mb-10">
            <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#1C1917]">
                  미국 S&amp;P 500 11대 섹터 ETF 실시간 추세 랭킹
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  시장 전체(SPY) 대비 60일 상대강도가 높은 주도 섹터를 파악합니다. 행을 클릭하면 차트가 열립니다.
                </p>
              </div>
              <span className="text-[11px] font-mono text-[#78716C] shrink-0">60거래일 수익률 순</span>
            </div>

            {lineupLoading && sectorRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#78716C] bg-white rounded-2xl border border-[#E8E2D8]">
                섹터 ETF 시세를 분석하는 중...
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E8E2D8] bg-white shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E8E2D8] text-[11px] font-bold bg-[#F5EFE6] text-[#57534E]">
                      <tr>
                        <th className="py-3.5 px-4">ETF (섹터)</th>
                        <th className="py-3.5 px-4 text-right">현재가 ($)</th>
                        <th className="py-3.5 px-4 text-right">오늘 등락</th>
                        <th className="py-3.5 px-4 text-right">20일 수익률</th>
                        <th className="py-3.5 px-4 text-right">60일 수익률</th>
                        <th className="py-3.5 px-4 text-right">SPY 대비 강도</th>
                        <th className="py-3.5 px-4 text-center">추세 상태</th>
                        <th className="py-3.5 px-4 text-center">차트</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D8]">
                      {sectorRows.map((row) => (
                        <tr
                          key={row.ticker}
                          onClick={() =>
                            setChartStock({
                              ticker: row.ticker,
                              companyName: row.name,
                              curPrice: row.curPrice,
                              returnPct: row.ret60Pct,
                              statusLabel: row.trendLabel,
                            })
                          }
                          className="hover:bg-[#FAF7F2] cursor-pointer transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <span className="font-mono font-black text-sm text-[#1C1917]">{row.ticker}</span>
                            <span className="ml-2 text-[#57534E] font-medium">{row.name}</span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-[#1C1917]">
                            ${row.curPrice.toFixed(2)}
                          </td>
                          <td className={`py-3.5 px-4 text-right font-mono font-semibold ${row.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {row.dayChangePct >= 0 ? '+' : ''}{row.dayChangePct.toFixed(2)}%
                          </td>
                          <td className={`py-3.5 px-4 text-right font-mono ${row.ret20Pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {row.ret20Pct >= 0 ? '+' : ''}{row.ret20Pct.toFixed(2)}%
                          </td>
                          <td className={`py-3.5 px-4 text-right font-mono font-bold ${row.ret60Pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {row.ret60Pct >= 0 ? '+' : ''}{row.ret60Pct.toFixed(2)}%
                          </td>
                          <td className={`py-3.5 px-4 text-right font-mono font-bold ${row.rsVsSpy >= 0 ? 'text-emerald-700' : 'text-stone-500'}`}>
                            {row.rsVsSpy >= 0 ? '+' : ''}{row.rsVsSpy.toFixed(2)}%p
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                row.tone === 'bull'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : row.tone === 'bear'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-stone-100 text-stone-700 border-stone-200'
                              }`}
                            >
                              {row.trendLabel}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <BarChart3 className="w-4 h-4 text-emerald-600 inline-block" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {lineupTab === 'oversold' && (
          <div className="space-y-4 mb-10">
            <div className="p-5 rounded-2xl border border-[#E8E2D8] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Zap className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm sm:text-base font-bold text-[#1C1917]">
                    단기 과매도 반등 레이더 (대형 주도주 눌림목 관찰)
                  </h3>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    단기 반등 모형 · 5년 백테스트 승률 54.1% 참고
                  </span>
                </div>
                <p className="text-xs text-[#57534E]">
                  200일선 위 대형주 중 2연속 하락·이격 {oversoldMinDisparity.toFixed(0)}% 이하 및 RSI(5) ≤ 25(또는 BB 하단) Tier 1 기준으로 정렬합니다. (과매도 집중 구간 {oversoldPullbackCount}건)
                </p>
              </div>
            </div>

            {lineupLoading && oversoldRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#78716C] bg-white rounded-2xl border border-[#E8E2D8]">
                주요 대형주 눌림목 지표를 분석하는 중...
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E8E2D8] bg-white shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E8E2D8] text-[11px] font-bold bg-[#F5EFE6] text-[#57534E]">
                      <tr>
                        <th className="py-3.5 px-4">종목 (Ticker)</th>
                        <th className="py-3.5 px-4 text-right">현재가 ($)</th>
                        <th className="py-3.5 px-4 text-right">오늘 등락</th>
                        <th className="py-3.5 px-4 text-right">1차 / 2차 목표가</th>
                        <th className="py-3.5 px-4 text-right">손절가</th>
                        <th className="py-3.5 px-4 text-right">RSI(5) / 하락</th>
                        <th className="py-3.5 px-4 text-right">중기 평균 이격</th>
                        <th className="py-3.5 px-4 text-center">상태</th>
                        <th className="py-3.5 px-4 text-center">차트</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D8]">
                      {oversoldRows.map((row) => {
                        const isLocked = !isPaid && row.isPullbackZone;
                        return (
                          <tr
                            key={row.ticker}
                            onClick={() => {
                              if (isLocked) {
                                onOpenCheckout?.();
                              } else {
                                setChartStock({
                                  ticker: row.ticker,
                                  companyName: row.companyName,
                                  curPrice: row.curPrice,
                                  entryPrice: row.curPrice,
                                  stopLoss: row.stopLoss,
                                  tp1Target: row.tp1Target,
                                  tp2Target: row.tp2Target,
                                  isDip: true,
                                  returnPct: row.ret5dPct,
                                  statusLabel: row.statusLabel,
                                });
                              }
                            }}
                            className="hover:bg-[#FAF7F2] cursor-pointer transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              {isLocked ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-stone-200 text-stone-700 font-mono font-bold text-xs select-none">
                                  <Lock className="w-3 h-3" />
                                  <span className="blur-[4px]">NVDA</span>
                                  <span>멤버 전용</span>
                                </span>
                              ) : (
                                <>
                                  <span className="font-mono font-black text-sm text-[#1C1917]">{row.ticker}</span>
                                  <span className="ml-2 text-[#57534E]">{row.companyName}</span>
                                </>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-[#1C1917]">
                              {isLocked ? '-' : `$${row.curPrice.toFixed(2)}`}
                            </td>
                            <td className={`py-3.5 px-4 text-right font-mono font-semibold ${row.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {row.dayChangePct >= 0 ? '+' : ''}{row.dayChangePct.toFixed(2)}%
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-700">
                              {isLocked || typeof row.tp1Target !== 'number'
                                ? '-'
                                : `$${row.tp1Target.toFixed(2)}${typeof row.tp2Target === 'number' ? ` / $${row.tp2Target.toFixed(2)}` : ''}`}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-semibold text-rose-600">
                              {isLocked || typeof row.stopLoss !== 'number'
                                ? '-'
                                : `$${row.stopLoss.toFixed(2)}`}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono text-[#57534E]">
                              {isLocked || typeof row.rsi5 !== 'number'
                                ? '-'
                                : `${row.rsi5.toFixed(1)} · ${row.downDays ?? 0}일`}
                            </td>
                            <td className={`py-3.5 px-4 text-right font-mono font-bold ${row.disparity25 <= oversoldMinDisparity ? 'text-amber-700' : 'text-[#57534E]'}`}>
                              {row.disparity25.toFixed(2)}%
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  row.isPullbackZone
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-stone-100 text-stone-700 border-stone-200'
                                }`}
                              >
                                {row.statusLabel}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {isLocked ? (
                                <Lock className="w-3.5 h-3.5 text-stone-400 inline-block" />
                              ) : (
                                <BarChart3 className="w-4 h-4 text-emerald-600 inline-block" />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 과매도 Tier 1 공식 누적 추적 일지 (algo_signals where signal_type='과매도 Tier 1') */}
            <div className="p-5 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm sm:text-base font-bold text-[#1C1917] flex items-center gap-2">
                    <History className="w-4 h-4 text-amber-500" />
                    <span>과매도 Tier 1 누적 추적 일지 ({dipSignals.length}건)</span>
                  </h4>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    매일 포착된 Tier 1 과매도 종목의 1차 목표가 · 손절가 · D+4 타임스톱 결과를 자동 기록합니다.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-xl border border-[#E8E2D8] bg-[#FAF7F2] text-[#1C1917]">
                    청산 {closedDipReturns.length}건 · 승률 <b>{closedDipReturns.length > 0 ? `${closedDipWinRate.toFixed(1)}%` : '집계 중'}</b>
                  </span>
                  <span className={`px-2.5 py-1 rounded-xl border border-[#E8E2D8] bg-[#FAF7F2] font-bold ${closedDipAvgRet >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    평균 {closedDipReturns.length > 0 ? `${closedDipAvgRet >= 0 ? '+' : ''}${closedDipAvgRet.toFixed(2)}%` : '-'}
                  </span>
                </div>
              </div>

              {dipSignals.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-[#DFD7C7] bg-[#FAF7F2] text-center text-xs text-[#78716C]">
                  과매도 Tier 1 누적 기록을 수집 중입니다. 다음 미국장 마감 후 포착되는 Tier 1 종목부터 이 일지에 자동 누적됩니다.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-[#E8E2D8] bg-[#F5EFE6] text-[11px] font-bold text-[#57534E]">
                      <tr>
                        <th className="py-3 px-4">포착일</th>
                        <th className="py-3 px-4">티커 / 종목명</th>
                        <th className="py-3 px-4 text-right">진입가</th>
                        <th className="py-3 px-4 text-right">1차 목표가</th>
                        <th className="py-3 px-4 text-right">손절가</th>
                        <th className="py-3 px-4 text-right">현재/청산가</th>
                        <th className="py-3 px-4 text-right">수익률</th>
                        <th className="py-3 px-4 text-center">상태</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D8]">
                      {dipSignals.slice(0, 20).map((ds) => {
                        const lockedDip = !isPaid && ds.status === 'active';
                        const q = liveQuotes[ds.ticker]?.curPrice;
                        const curP = ds.status === 'active'
                          ? (q ?? (ds.entry_price * (1 + (ds.return_pct ?? 0) / 100)))
                          : ds.exit_price;
                        const ret = ds.status === 'active' && q && ds.entry_price > 0
                          ? ((q - ds.entry_price) / ds.entry_price) * 100
                          : Number(ds.return_pct ?? 0);
                        const isDipGain = ret >= 0;
                        return (
                          <tr
                            key={ds.id}
                            onClick={() => {
                              if (lockedDip) onOpenCheckout?.();
                              else {
                                setChartStock({
                                  ticker: ds.ticker,
                                  companyName: decodeHtmlEntities(ds.company_name),
                                  curPrice: curP ?? undefined,
                                  entryPrice: ds.entry_price,
                                  stopLoss: ds.stop_loss,
                                  exitPrice: ds.exit_price,
                                  tp1Target: ds.take_profit,
                                  isDip: true,
                                  returnPct: ret,
                                  statusLabel: ds.status === 'active' ? '보유 중' : isDipGain ? '익절 완료' : '손절/타임스톱',
                                });
                              }
                            }}
                            className="hover:bg-[#FAF7F2] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4 font-mono text-[#57534E]">{ds.entry_date}</td>
                            <td className="py-3 px-4">
                              {lockedDip ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-200 text-stone-700 font-mono font-bold text-xs">
                                  <Lock className="w-3 h-3" />
                                  <span>멤버 전용</span>
                                </span>
                              ) : (
                                <>
                                  <span className="font-mono font-bold text-[#1C1917]">{ds.ticker}</span>
                                  <span className="ml-2 text-[#78716C]">{decodeHtmlEntities(ds.company_name)}</span>
                                </>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono">{lockedDip ? '-' : `$${ds.entry_price.toFixed(2)}`}</td>
                            <td className="py-3 px-4 text-right font-mono text-emerald-700">{lockedDip || !ds.take_profit ? '-' : `$${Number(ds.take_profit).toFixed(2)}`}</td>
                            <td className="py-3 px-4 text-right font-mono text-rose-600">{lockedDip || !ds.stop_loss ? '-' : `$${Number(ds.stop_loss).toFixed(2)}`}</td>
                            <td className="py-3 px-4 text-right font-mono font-bold">{lockedDip || !curP ? '-' : `$${curP.toFixed(2)}`}</td>
                            <td className={`py-3 px-4 text-right font-mono font-bold ${isDipGain ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {lockedDip ? '-' : `${ret >= 0 ? '+' : ''}${ret.toFixed(2)}%`}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                ds.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : isDipGain
                                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}>
                                {ds.status === 'active' ? '보유 중' : isDipGain ? '익절 완료' : '손절/타임스톱'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {lineupTab === 'breakout' && (
          <>

        {/* 4 Metric Bento Cards (computed strictly from closed algo_signals) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 mb-8">
          <div className="p-3.5 sm:p-5 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs">
            <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 text-[#78716C]">
              <span className="truncate">청산 건당 평균 수익률</span>
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0 ml-1" />
            </div>
            {loading ? (
              <div className="space-y-2 py-1">
                <div className="h-7 sm:h-8 w-24 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3 w-32 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className={`text-xl sm:text-3xl font-extrabold font-mono tracking-tight ${closedAvgReturn >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {closedCount > 0 ? `${closedAvgReturn >= 0 ? '+' : ''}${closedAvgReturn.toFixed(2)}%` : '집계 중'}
                </div>
                <div className="text-[10px] sm:text-[11px] mt-1 text-[#A8A29E] truncate">{closedPeriodLabel}</div>
              </>
            )}
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs">
            <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 text-[#78716C]">
              <span className="truncate">청산 기준 수익 비율</span>
              <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 shrink-0 ml-1" />
            </div>
            {loading ? (
              <div className="space-y-2 py-1">
                <div className="h-7 sm:h-8 w-20 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3 w-36 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className="text-xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#1C1917]">
                  {closedCount > 0 ? `${closedWinRate.toFixed(1)}%` : '집계 중'}
                </div>
                <div className="text-[10px] sm:text-[11px] mt-1 text-[#A8A29E] truncate">
                  수익 {closedWins.length}건 · 손실 {closedLosses.length}건 ({closedPeriodLabel})
                </div>
              </>
            )}
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs">
            <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 text-[#78716C]">
              <span className="truncate">청산 평균 손익비</span>
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 shrink-0 ml-1" />
            </div>
            {loading ? (
              <div className="space-y-2 py-1">
                <div className="h-7 sm:h-8 w-24 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3 w-32 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className="text-xl sm:text-3xl font-extrabold font-mono tracking-tight text-amber-700">
                  {closedCount > 0 ? `${closedPayoff} : 1` : '집계 중'}
                </div>
                <div className="text-[10px] sm:text-[11px] mt-1 text-[#A8A29E] truncate">{closedPeriodLabel}</div>
              </>
            )}
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs">
            <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 text-[#78716C]">
              <span className="truncate">청산 건 최대 단일 손실</span>
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-stone-600 shrink-0 ml-1" />
            </div>
            {loading ? (
              <div className="space-y-2 py-1">
                <div className="h-7 sm:h-8 w-24 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3 w-32 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className="text-xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#44403C]">
                  {closedCount > 0 ? `${worstClosedLoss.toFixed(2)}%` : '집계 중'}
                </div>
                <div className="text-[10px] sm:text-[11px] mt-1 text-[#A8A29E] truncate">{closedPeriodLabel}</div>
              </>
            )}
          </div>
        </div>

        {/* Live Records Controls */}
        <div className="p-3 rounded-2xl border border-[#DFD7C7] bg-[#F5EFE6] mb-6 relative overflow-hidden">
          {loading && (
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-[#E8E2D8] overflow-hidden">
              <div className="h-full w-2/5 bg-emerald-500 rounded-full loading-sweep-bar" />
            </div>
          )}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1C1917]">
              <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse shrink-0" />
              {loading ? (
                <span>공식 포착·청산 기록 및 실시간 시세 동기화 중...</span>
              ) : (
                <>
                  <span>공식 포착·청산 기록 ({breakoutSignals.length}건)</span>
                  {lastUpdated && (
                    <span className="text-[11px] font-normal text-[#78716C]">· 시세 갱신 {lastUpdated}</span>
                  )}
                </>
              )}
            </div>
            <span className="text-[11px] font-semibold text-[#78716C]">
              {loading ? (
                <span className="inline-block h-3.5 w-20 rounded bg-[#E5DEC9] animate-pulse align-middle" />
              ) : (
                `${filtered.length}건 표시 중`
              )}
            </span>
          </div>
        </div>

        <div className="space-y-6">
            {renderSignalTable(
              isPaid
                ? filtered
                : [
                    ...(filter === 'all' || filter === 'active'
                      ? Array.from({ length: lockedActiveCount }).map((_, idx) => ({
                          id: `locked-${idx}`,
                          ticker: 'HIDDEN',
                          company_name: '멤버 전용 진행 중 시그널',
                          entry_date: 'LIVE',
                          entry_price: 0,
                          exit_date: null,
                          exit_price: null,
                          return_pct: null,
                          max_return_pct: null,
                          stop_loss: null,
                          status: 'active' as const,
                          signal_type: '모멘텀 추세',
                          isLockedPreview: true,
                        }))
                      : []),
                    ...filtered,
                  ],
              true
            )}

            {!isPaid && (
              <div className="p-6 rounded-2xl border border-[#E8E2D8] bg-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
                <div className="space-y-1 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                    <Lock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>진행 중(active) 실시간 포착 내역은 유료 멤버십 회원에게만 제공됩니다</span>
                  </div>
                  <p className="text-xs text-[#57534E]">
                    청산이 완료된(closed) 과거 공식 기록은 모두에게 공개되며, 진행 중인 실시간 목록과 단방향 텔레그램 알림은 멤버십 가입 시 열람할 수 있습니다.
                  </p>
                </div>
                <button
                  onClick={onOpenCheckout}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>멤버십 안내 보기</span>
                </button>
              </div>
            )}
          </div>

      {/* =========================================================================
          SEPARATE SECTION: 과거 데이터 시뮬레이션 (BACKTEST_SIGNALS 분리)
         ========================================================================= */}
      <div className="pt-8 border-t border-[#E8E2D8] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xl sm:text-2xl font-black text-[#1C1917]">과거 데이터 시뮬레이션</h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-200 text-stone-700 border border-stone-300">
                가상 성과
              </span>
            </div>
            <p className="text-xs text-[#57534E]">
              과거 데이터로 계산한 시뮬레이션이며 실제 수익이 아닙니다. 수수료·세금·슬리피지 미반영
            </p>
          </div>
          <span className="text-[11px] font-mono text-[#78716C] bg-white border border-[#E8E2D8] px-3 py-1.5 rounded-xl self-start sm:self-auto">
            산출 기간: 2024년 참고 예시 ({BACKTEST_SIGNALS.length}건)
          </span>
        </div>

        {renderSignalTable(BACKTEST_SIGNALS, false)}
      </div>
      </>
        )}

      {/* Bottom CTA Box */}
      <div className="p-5 sm:p-8 rounded-2xl border border-[#E8E2D8] bg-gradient-to-r from-[#F5EFE6] via-white to-[#F5EFE6] flex flex-col md:flex-row items-center justify-between gap-5 shadow-xs">
        <div className="space-y-1 text-center md:text-left">
          <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider font-mono">
            Portfolio Tracker
          </div>
          <h4 className="text-base sm:text-xl font-bold text-[#1C1917]">
            내 보유 종목의 실시간 평가손익과 시그널 포함 여부를 확인하세요
          </h4>
          <p className="text-xs sm:text-sm text-[#57534E]">
            매수가와 수량을 입력하면 실시간 원/달러 환율과 시세 기준으로 평가 금액을 계산합니다.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm transition-all shadow-md shadow-emerald-600/20 whitespace-nowrap cursor-pointer"
        >
          <Wallet className="w-4 h-4" />
          <span>자산관리 포털 열기</span>
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Interactive TradingView Chart Modal */}
      <TradingViewModal stock={chartStock} onClose={() => setChartStock(null)} />
    </div>
  );

  function renderSignalTable(items: Signal[], isLive: boolean) {
    const totalPages = isLive ? Math.max(1, Math.ceil(items.length / SIGNAL_PAGE_SIZE)) : 1;
    const safePage = Math.min(signalPage, totalPages);
    const visibleItems = isLive
      ? items.slice((safePage - 1) * SIGNAL_PAGE_SIZE, safePage * SIGNAL_PAGE_SIZE)
      : items;
    const startItemIdx = (safePage - 1) * SIGNAL_PAGE_SIZE;
    return (
      <>
        {/* Filter subtabs + Sort */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex flex-wrap p-1 rounded-xl border border-[#DFD7C7] bg-[#F5EFE6] w-full sm:w-auto gap-0.5">
            <button
              onClick={() => setFilter('all')}
              className={`flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all text-center cursor-pointer ${
                filter === 'all'
                  ? 'bg-white text-[#1C1917] shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              전체 ({items.length})
            </button>
            <button
              onClick={() => setFilter('active')}
              className={`flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all text-center cursor-pointer ${
                filter === 'active'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              보유 중
            </button>
            <button
              onClick={() => setFilter('take_profit')}
              className={`flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all text-center cursor-pointer ${
                filter === 'take_profit'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              익절
            </button>
            <button
              onClick={() => setFilter('stop_loss')}
              className={`flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all text-center cursor-pointer ${
                filter === 'stop_loss'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              손절
            </button>
          </div>
          <div className="flex items-center gap-2 ml-auto flex-wrap">
            {isLive && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="티커·종목명·날짜 검색"
                  value={signalSearch}
                  onChange={(e) => setSignalSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-[#DFD7C7] bg-white text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none focus:border-emerald-500 w-44"
                />
              </div>
            )}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="정렬 기준"
              className="px-3 py-1.5 rounded-xl border border-[#DFD7C7] bg-white text-xs font-semibold text-[#1C1917] focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="latest">최신순</option>
              <option value="return_desc">수익률 높은순</option>
              <option value="return_asc">수익률 낮은순</option>
            </select>
          </div>
        </div>

        {/* 1. Mobile Cards View (< md) */}
        <div className="block md:hidden space-y-3 mb-8">
          {isLive && loading && visibleItems.length === 0 ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={`sk-mob-${i}`} className="p-4 rounded-2xl border border-[#E8E2D8] bg-white space-y-3 animate-pulse">
                <div className="flex items-center justify-between">
                  <div className="h-4 w-28 rounded bg-[#EFE9DF]" />
                  <div className="h-5 w-16 rounded-full bg-[#F5EFE6]" />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#F5EFE6]">
                  <div className="h-3.5 w-24 rounded bg-[#EFE9DF]" />
                  <div className="h-5 w-16 rounded bg-[#EFE9DF]" />
                </div>
              </div>
            ))
          ) : (
            visibleItems.map((s, idx) => {
            const quote = liveQuotes[s.ticker];
            const livePrice = quote?.curPrice && quote.curPrice > 0 ? quote.curPrice : undefined;
            const displayPrice = s.status === 'active'
              ? (livePrice ?? (s.entry_price * (1 + (s.return_pct ?? 0) / 100)))
              : s.exit_price;

            const displayReturn = (s.status === 'active' && livePrice && s.entry_price > 0)
              ? Number((((livePrice - s.entry_price) / s.entry_price) * 100).toFixed(2))
              : s.return_pct;

            const isGain = (displayReturn ?? 0) >= 0;

            return (
              <div
                key={s.id}
                className="p-4 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs transition-all"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {s.isLockedPreview ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-200 text-stone-600 font-mono font-black text-xs select-none">
                        <Lock className="w-3 h-3" />
                        <span className="blur-[4px]">NVDA</span>
                        <span>멤버 전용</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setChartStock({
                            ticker: s.ticker,
                            companyName: decodeHtmlEntities(s.company_name),
                            curPrice: displayPrice ?? undefined,
                            entryPrice: s.entry_price,
                            stopLoss: s.stop_loss,
                            exitPrice: s.exit_price,
                            returnPct: displayReturn,
                            statusLabel: s.status === 'active' ? '보유 중' : isGain ? '익절 완료' : '손절 기준 도달',
                            chandelierArmed: Number(s.max_return_pct ?? 0) >= 8.0,
                            activationPrice: s.entry_price > 0 ? Math.round(s.entry_price * 1.08 * 100) / 100 : null,
                            profitFloorStop: s.entry_price > 0 ? Math.round(s.entry_price * 1.01 * 100) / 100 : null,
                          })
                        }
                        className="inline-flex items-center gap-1 font-mono font-black text-sm text-[#1C1917] hover:text-emerald-700 transition shrink-0 cursor-pointer"
                        title="차트 보기"
                      >
                        <span>{s.ticker}</span>
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                      </button>
                    )}
                    <span className="text-xs text-[#78716C] truncate max-w-[100px] sm:max-w-[160px]">{decodeHtmlEntities(s.company_name)}</span>
                    {isLive && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        {startItemIdx + idx + 1}호
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 ml-1">
                    {s.status === 'active' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <Clock className="w-3 h-3 animate-spin text-emerald-600" />
                        <span>보유 중</span>
                      </span>
                    ) : isGain ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                        <CheckCircle2 className="w-3 h-3 text-teal-600" />
                        <span>익절 완료</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                        <span>손절 기준 도달</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs py-2 my-2 border-y border-[#E8E2D8]">
                  <div>
                    <span className="text-[#A8A29E] block text-[10px]">진입일 / 진입가</span>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span className="font-mono font-bold text-xs text-[#1C1917]">${s.entry_price.toFixed(2)}</span>
                      <span className="text-[10px] text-[#A8A29E]">({s.entry_date})</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-[#A8A29E] block text-[10px]">
                      {s.status === 'active' ? '현재 실시간 시세' : '청산가 / 손절선'}
                    </span>
                    <div className="flex items-center gap-1 font-mono font-bold text-xs text-[#1C1917] flex-wrap mt-0.5">
                      {s.status === 'active' ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping inline-block shrink-0" />
                          <span>${displayPrice?.toFixed(2)}</span>
                          {quote?.dayChangePct !== undefined && (
                            <span className={`text-[10px] font-bold ${quote.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                              ({quote.dayChangePct >= 0 ? '+' : ''}{quote.dayChangePct.toFixed(2)}%)
                            </span>
                          )}
                        </>
                      ) : (
                        <span>{s.exit_price ? `$${s.exit_price.toFixed(2)}` : (s.stop_loss ? `$${s.stop_loss.toFixed(2)}` : '-')}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="text-[11px] text-[#78716C]">
                    최고 {s.max_return_pct ? `+${s.max_return_pct.toFixed(1)}%` : '-'}
                    <span className="text-[10px] text-[#A8A29E] ml-1.5 font-medium">{s.signal_type}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-[#A8A29E] block">
                      {s.status === 'active' ? '현재 실시간 평가' : '최종 실현 수익률'}
                    </span>
                    <span className={`font-mono font-black text-sm sm:text-base ${isGain ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {displayReturn !== null ? `${displayReturn > 0 ? '+' : ''}${displayReturn.toFixed(2)}%` : '추세 추종 중'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>

        {/* 2. Desktop Table View (>= md) */}
        <div className="hidden md:block rounded-2xl border border-[#E8E2D8] bg-white shadow-xs overflow-hidden transition-all">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E8E2D8] text-[11px] font-bold uppercase tracking-wider bg-[#F5EFE6] text-[#57534E]">
                <tr>
                  <th className="py-3.5 px-4">종목 (Ticker)</th>
                  <th className="py-3.5 px-4">알고리즘 포착일</th>
                  <th className="py-3.5 px-4">진입 매수가 ($)</th>
                  <th className="py-3.5 px-4">현재 실시간가 ($)</th>
                  <th className="py-3.5 px-4">청산일 / 손절선</th>
                  <th className="py-3.5 px-4 text-right">최고 수익률</th>
                  <th className="py-3.5 px-4 text-right">
                    {filter === 'active' ? '현재 실시간 평가수익률' : (filter === 'take_profit' || filter === 'stop_loss') ? '최종 실현 수익률' : '수익률 (실시간/실현)'}
                  </th>
                  <th className="py-3.5 px-4 text-center">알고리즘 상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E2D8]">
                {isLive && loading && visibleItems.length === 0 ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={`sk-dt-${i}`} className="animate-pulse">
                      <td className="py-4 px-4"><div className="h-4 w-28 rounded bg-[#EFE9DF]" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-20 rounded bg-[#F5EFE6]" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-16 rounded bg-[#F5EFE6]" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-20 rounded bg-[#EFE9DF]" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-24 rounded bg-[#F5EFE6]" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-14 rounded bg-[#F5EFE6] ml-auto" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-16 rounded bg-[#EFE9DF] ml-auto" /></td>
                      <td className="py-4 px-4"><div className="h-5 w-20 rounded-full bg-[#F5EFE6] mx-auto" /></td>
                    </tr>
                  ))
                ) : (
                  visibleItems.map((s, idx) => {
                  const quote = liveQuotes[s.ticker];
                  const livePrice = quote?.curPrice && quote.curPrice > 0 ? quote.curPrice : undefined;
                  const displayPrice = s.status === 'active'
                    ? (livePrice ?? (s.entry_price * (1 + (s.return_pct ?? 0) / 100)))
                    : s.exit_price;

                  const displayReturn = (s.status === 'active' && livePrice && s.entry_price > 0)
                    ? Number((((livePrice - s.entry_price) / s.entry_price) * 100).toFixed(2))
                    : s.return_pct;

                  const isGain = (displayReturn ?? 0) >= 0;

                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-[#FAF7F2] transition-colors"
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          {s.isLockedPreview ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-stone-200 text-stone-700 font-mono font-bold text-xs select-none">
                              <Lock className="w-3 h-3" />
                              <span className="blur-[4px]">AAPL</span>
                              <span>멤버 전용</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setChartStock({
                                  ticker: s.ticker,
                                  companyName: decodeHtmlEntities(s.company_name),
                                  curPrice: displayPrice ?? undefined,
                                  entryPrice: s.entry_price,
                                  stopLoss: s.stop_loss,
                                  exitPrice: s.exit_price,
                                  returnPct: displayReturn,
                                  statusLabel: s.status === 'active' ? '보유 중' : isGain ? '익절 완료' : '손절 기준 도달',
                            chandelierArmed: Number(s.max_return_pct ?? 0) >= 8.0,
                            activationPrice: s.entry_price > 0 ? Math.round(s.entry_price * 1.08 * 100) / 100 : null,
                            profitFloorStop: s.entry_price > 0 ? Math.round(s.entry_price * 1.01 * 100) / 100 : null,
                                })
                              }
                              className="inline-flex items-center gap-1.5 font-mono font-bold text-sm text-[#1C1917] hover:text-emerald-700 transition cursor-pointer"
                              title="트레이딩뷰 차트 열기"
                            >
                              <span>{s.ticker}</span>
                              <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                            </button>
                          )}
                          <span className="text-[11px] text-[#78716C]">{decodeHtmlEntities(s.company_name)}</span>
                          {isLive && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {startItemIdx + idx + 1}호
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] block mt-0.5 text-[#A8A29E]">
                          {s.signal_type}
                          {s.status === 'active' && !s.isLockedPreview && (
                            <span className={`ml-1.5 font-semibold ${Number(s.max_return_pct ?? 0) >= 8.0 ? 'text-emerald-700' : 'text-[#78716C]'}`}>
                              · {Number(s.max_return_pct ?? 0) >= 8.0 ? '추적 활성화 (+8% 돌파)' : '추적 대기 (+8% 미도달)'}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-4 px-4 font-mono text-[#57534E]">
                        {s.entry_date}
                      </td>
                      <td className="py-4 px-4 font-mono font-bold text-[#1C1917]">
                        ${s.entry_price.toFixed(2)}
                      </td>
                      <td className="py-4 px-4 font-mono font-bold">
                        {s.status === 'active' ? (
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            <span className="text-[#1C1917]">${displayPrice?.toFixed(2)}</span>
                            {quote?.dayChangePct !== undefined && (
                              <span className={`text-[10px] font-bold ${quote.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                ({quote.dayChangePct >= 0 ? '+' : ''}{quote.dayChangePct.toFixed(2)}%)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#78716C]">{s.exit_price ? `$${s.exit_price.toFixed(2)} (청산)` : '-'}</span>
                        )}
                      </td>
                      <td className="py-4 px-4 font-mono text-[#57534E]">
                        {s.exit_date ? s.exit_date : (s.stop_loss ? `$${s.stop_loss.toFixed(2)} (손절가)` : '홀딩 중')}
                      </td>
                      <td className="py-4 px-4 text-right font-mono font-bold text-[#78716C]">
                        {s.max_return_pct ? `+${s.max_return_pct.toFixed(1)}%` : '-'}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <span className={`font-mono font-black text-sm ${
                          isGain ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {displayReturn !== null ? `${displayReturn > 0 ? '+' : ''}${displayReturn.toFixed(2)}%` : '보유 중'}
                        </span>
                        <span className="block text-[10px] text-[#A8A29E]">
                          {s.status === 'active' ? '실시간 라이브' : '최종 실현'}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-center">
                        {s.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Clock className="w-3 h-3 animate-spin text-emerald-600" />
                            <span>보유 중</span>
                          </span>
                        ) : isGain ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                            <CheckCircle2 className="w-3 h-3 text-teal-600" />
                            <span>익절 완료</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                            <span>손절 기준 도달</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {isLive && items.length > SIGNAL_PAGE_SIZE && (
          <div className="flex items-center justify-between gap-2 pt-4 pb-2 text-xs">
            <span className="font-mono text-[#78716C]">
              총 {items.length}건 중 {startItemIdx + 1}–{Math.min(items.length, safePage * SIGNAL_PAGE_SIZE)}건
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setSignalPage(safePage - 1)}
                className="px-3 py-1.5 rounded-xl border border-[#DFD7C7] bg-white hover:bg-[#F5EFE6] font-semibold text-[#1C1917] transition disabled:opacity-40 cursor-pointer"
              >
                이전
              </button>
              <span className="px-2.5 font-mono font-bold text-[#1C1917]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setSignalPage(safePage + 1)}
                className="px-3 py-1.5 rounded-xl border border-[#DFD7C7] bg-white hover:bg-[#F5EFE6] font-semibold text-[#1C1917] transition disabled:opacity-40 cursor-pointer"
              >
                다음
              </button>
            </div>
          </div>
        )}
      </>
    );
  }
}
