'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { 
  ArrowLeft, Plus, Trash2, TrendingUp, DollarSign, RefreshCw, 
  ShieldCheck, AlertCircle, Sparkles, ExternalLink, ArrowUpRight, 
  ArrowDownRight, Check, X, LogIn, LogOut, Wallet, Sliders, ChevronRight,
  Lock, User as UserIcon, BarChart3, PieChart, Pencil, Download, History
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import AuthModal from '@/components/AuthModal';
import CheckoutModal from '@/components/CheckoutModal';
import MarketThermometer, { MarketHealthData } from '@/components/MarketThermometer';
import TradingViewModal, { ChartModalStock } from '@/components/TradingViewModal';
import { formatStockLabel } from '@/lib/stockNames';

interface PortfolioItem {
  id: string;
  ticker: string;
  shares: number;
  buy_price: number;
  notes?: string;
  created_at?: string;
}

interface QuoteData {
  ticker: string;
  curPrice: number;
  prevClose: number;
  dayChange: number;
  dayChangePct: number;
}

interface AlgoSignalMatch {
  ticker: string;
  company_name: string;
  return_pct: number | null;
  status: string;
}

interface TickerSearchOption {
  symbol: string;
  name: string;
  koName?: string;
  exchange: string;
}

interface EquitySnapshot {
  snapshot_date: string;
  total_equity_usd: number;
  invested_usd: number;
  pnl_usd: number;
  pnl_pct: number;
  usd_krw_rate: number;
}

interface ClosedTradeRecord {
  id: string;
  ticker: string;
  company_name?: string;
  shares: number;
  buy_price: number;
  sell_price: number;
  realized_pnl_usd: number;
  realized_pct: number;
  exit_date: string;
  reason: string;
  notes?: string;
  created_at: string;
}

function getKstTodayStr(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatIsoToKstDate(iso?: string): string {
  if (!iso) return getKstTodayStr();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10) || getKstTodayStr();
  }
}

function buyDateToIso(dateStr?: string): string {
  const clean = (dateStr || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return `${clean}T12:00:00.000Z`;
  }
  return `${getKstTodayStr()}T12:00:00.000Z`;
}

interface PortfolioRiskMetrics {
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

type DashChartRange = '1M' | '3M' | '6M' | '1Y' | 'ALL';
const DASH_RANGE_DAYS: Record<DashChartRange, number | null> = {
  '1M': 22,
  '3M': 66,
  '6M': 132,
  '1Y': 252,
  ALL: null,
};

function smoothSvgPath(pts: [number, number][]): string {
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

function isWeekdayDateStr(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return true;
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day !== 0 && day !== 6;
}

function getKstWeekdaySnapshotDate(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const day = kst.getUTCDay();
  if (day === 6) kst.setUTCDate(kst.getUTCDate() - 1); // Saturday -> Friday
  else if (day === 0) kst.setUTCDate(kst.getUTCDate() - 2); // Sunday -> Friday
  return kst.toISOString().slice(0, 10);
}

const POPULAR_CHIPS = [
  { ticker: 'NVDA', label: '엔비디아' },
  { ticker: 'PLTR', label: '팔란티어' },
  { ticker: 'TSLA', label: '테슬라' },
  { ticker: 'AAPL', label: '애플' },
  { ticker: 'MSFT', label: '마이크로소프트' },
  { ticker: 'META', label: '메타' },
  { ticker: 'AMZN', label: '아마존' },
];

const DEMO_PORTFOLIO: PortfolioItem[] = [];

export default function DashboardPage() {
  const [user, setUser] = useState<any>(null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [quotes, setQuotes] = useState<Record<string, QuoteData>>({});
  const [usdKrwRate, setUsdKrwRate] = useState<number>(1337);
  const [currencyMode, setCurrencyMode] = useState<'USD' | 'KRW'>('KRW');
  const [algoSignals, setAlgoSignals] = useState<Record<string, AlgoSignalMatch>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [quotesLoaded, setQuotesLoaded] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [newTicker, setNewTicker] = useState<string>('');
  const [newShares, setNewShares] = useState<string>('');
  const [newBuyPrice, setNewBuyPrice] = useState<string>('');
  const [newBuyDate, setNewBuyDate] = useState<string>(getKstTodayStr());
  const [newNotes, setNewNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [fetchingPrice, setFetchingPrice] = useState<boolean>(false);
  const [isManualBuyPrice, setIsManualBuyPrice] = useState<boolean>(false);
  const [isManualNotes, setIsManualNotes] = useState<boolean>(false);
  const [tickerSuggestions, setTickerSuggestions] = useState<TickerSearchOption[]>([]);
  const [showTickerDropdown, setShowTickerDropdown] = useState<boolean>(false);
  const [searchingTickers, setSearchingTickers] = useState<boolean>(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(0);
  const [livePreviewQuote, setLivePreviewQuote] = useState<{ ticker: string; curPrice: number; dayChangePct: number } | null>(null);
  const [addError, setAddError] = useState<string>('');
  const backfillAttemptedRef = useRef<Set<string>>(new Set());

  // Auth State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [paidUntil, setPaidUntil] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [equitySnapshots, setEquitySnapshots] = useState<EquitySnapshot[]>([]);
  const [chartMetric, setChartMetric] = useState<'equity' | 'pnl'>('equity');
  const [chartRange, setChartRange] = useState<DashChartRange>('ALL');
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);
  const [spyHistory, setSpyHistory] = useState<Record<string, number>>({});
  const [showSpyBenchmark, setShowSpyBenchmark] = useState<boolean>(true);
  const [showDailyLog, setShowDailyLog] = useState<boolean>(false);
  const chartScrollRef = useRef<HTMLDivElement | null>(null);
  const [reissuingInvite, setReissuingInvite] = useState<boolean>(false);
  const [reissueMessage, setReissueMessage] = useState<string>('');
  const [sectorMap, setSectorMap] = useState<Record<string, string>>({});
  const [portfolioRisks, setPortfolioRisks] = useState<Record<string, PortfolioRiskMetrics>>({});
  const [chartModalStock, setChartModalStock] = useState<ChartModalStock | null>(null);

  // Merge / Edit / Sell / Closed Trades Journal State
  const [mergeExistingOnAdd, setMergeExistingOnAdd] = useState<boolean>(true);
  const [editingItem, setEditingItem] = useState<PortfolioItem | null>(null);
  const [editShares, setEditShares] = useState<string>('');
  const [editBuyPrice, setEditBuyPrice] = useState<string>('');
  const [editBuyDate, setEditBuyDate] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editSaving, setEditSaving] = useState<boolean>(false);
  const [editError, setEditError] = useState<string>('');

  const [sellingItem, setSellingItem] = useState<PortfolioItem | null>(null);
  const [sellShares, setSellShares] = useState<string>('');
  const [sellPrice, setSellPrice] = useState<string>('');
  const [sellDate, setSellDate] = useState<string>('');
  const [sellReason, setSellReason] = useState<string>('익절 완료');
  const [sellNotes, setSellNotes] = useState<string>('');
  const [sellSaving, setSellSaving] = useState<boolean>(false);
  const [sellError, setSellError] = useState<string>('');
  const [closedTrades, setClosedTrades] = useState<ClosedTradeRecord[]>([]);

  const supabase = createClient();

  // 1. Check Auth & Load Data
  useEffect(() => {
    async function init() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setUser(session.user);
          loadClosedTrades(session.user.id);
          await Promise.all([
            loadUserPortfolio(session.user.id),
            loadEquitySnapshots(session.user.id),
          ]);
        } else {
          setUser(null);
          loadClosedTrades();
          if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('deepalgo_portfolio');
            if (saved) {
              try { setPortfolio(JSON.parse(saved)); } catch {}
            }
          }
        }
        await loadAlgoSignals();
      } catch (err) {
        console.error('Init error:', err);
      } finally {
        setLoading(false);
      }
    }
    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser(session.user);
        loadClosedTrades(session.user.id);
        await Promise.all([
          loadUserPortfolio(session.user.id),
          loadEquitySnapshots(session.user.id),
        ]);
      } else {
        setUser(null);
        setEquitySnapshots([]);
        loadClosedTrades();
        if (typeof window !== 'undefined') {
          const saved = localStorage.getItem('deepalgo_portfolio');
          if (saved) {
            try { setPortfolio(JSON.parse(saved)); } catch {}
          } else {
            setPortfolio([]);
          }
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function checkPaid() {
      if (!user) {
        setIsPaid(false);
        setPaidUntil(null);
        setInviteLink(null);
        return;
      }
      try {
        const res = await fetch('/api/payment/status', { cache: 'no-store' });
        if (res.ok) {
          const st = await res.json();
          setIsPaid(Boolean(st.isPaid));
          setPaidUntil(st.paidUntil || null);
          setInviteLink(st.inviteLink || null);
          return;
        }
      } catch {
        // fallback below
      }
      if (user.email === (process.env.ADMIN_EMAIL || '')) {
        setIsPaid(true);
      }
    }
    checkPaid();
  }, [user]);

  function getClosedTradesStorageKey(userId?: string) {
    return userId ? `deepalgo_closed_trades_${userId}` : 'deepalgo_closed_trades_guest';
  }

  function loadClosedTrades(userId?: string) {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(getClosedTradesStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setClosedTrades(
            parsed.sort((a: ClosedTradeRecord, b: ClosedTradeRecord) =>
              `${b.exit_date}|${b.created_at}`.localeCompare(`${a.exit_date}|${a.created_at}`)
            )
          );
          return;
        }
      }
    } catch {}
    setClosedTrades([]);
  }

  function persistClosedTrades(next: ClosedTradeRecord[], userId?: string) {
    setClosedTrades(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(getClosedTradesStorageKey(userId), JSON.stringify(next));
      } catch {}
    }
  }

  async function loadUserPortfolio(userId: string) {
    try {
      const { data, error } = await supabase
        .from('user_portfolios')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (data && !error) {
        setPortfolio(data);
      } else {
        setPortfolio([]);
      }
    } catch (e) {
      console.warn('Portfolio load error:', e);
      setPortfolio([]);
    }
  }

  async function loadEquitySnapshots(userId: string) {
    const lsKey = `deepalgo_equity_snapshots_${userId}`;
    try {
      const { data, error } = await supabase
        .from('user_equity_snapshots')
        .select('snapshot_date, total_equity_usd, invested_usd, pnl_usd, pnl_pct, usd_krw_rate')
        .eq('user_id', userId)
        .order('snapshot_date', { ascending: true })
        .limit(90);

      if (data && !error) {
        const normalized = data
          .map((r: any) => ({
            snapshot_date: String(r.snapshot_date),
            total_equity_usd: Number(r.total_equity_usd || 0),
            invested_usd: Number(r.invested_usd || 0),
            pnl_usd: Number(r.pnl_usd || 0),
            pnl_pct: Number(r.pnl_pct || 0),
            usd_krw_rate: Number(r.usd_krw_rate || 1340),
          }))
          .filter((r) => isWeekdayDateStr(r.snapshot_date));
        setEquitySnapshots(normalized);
        try {
          localStorage.setItem(lsKey, JSON.stringify(normalized));
        } catch {}
        return;
      }
    } catch {
      // Fallback to localStorage if migration table not created yet
    }
    try {
      const raw = localStorage.getItem(lsKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setEquitySnapshots(parsed.filter((r: any) => isWeekdayDateStr(String(r?.snapshot_date || ''))));
        }
      }
    } catch {}
  }

  async function loadAlgoSignals() {
    try {
      const { data } = await supabase
        .from('algo_signals')
        .select('*')
        .eq('status', 'active');

      if (data) {
        const map: Record<string, AlgoSignalMatch> = {};
        data.forEach((s: any) => {
          map[s.ticker.toUpperCase()] = {
            ticker: s.ticker,
            company_name: s.company_name,
            return_pct: s.return_pct,
            status: s.status,
          };
        });
        setAlgoSignals(map);
      }
    } catch (e) {
      console.warn('Algo signals load error:', e);
    }
  }

  // 2. Fetch Live Real-Time Quotes, USD/KRW Exchange Rate, Ticker Sectors & Risk Metrics (-2.5N / +8% / -4.0N)
  useEffect(() => {
    fetchQuotes();
    const uniqueTickers = Array.from(new Set(portfolio.map((p) => p.ticker.toUpperCase()))).filter(Boolean);
    if (uniqueTickers.length > 0) {
      fetch(`/api/ticker-sectors?tickers=${encodeURIComponent(uniqueTickers.join(','))}`)
        .then((r) => r.json())
        .then((j) => {
          if (j?.success && j?.sectors) {
            setSectorMap(j.sectors);
          }
        })
        .catch(() => {});

      const riskQuery = portfolio
        .filter((p) => p.ticker && p.buy_price > 0)
        .slice(0, 40)
        .map((p) => `${p.id}:${p.ticker.toUpperCase()}:${p.buy_price}:${p.created_at ? formatIsoToKstDate(p.created_at) : ''}`)
        .join(',');
      if (riskQuery) {
        fetch(`/api/portfolio-risk?items=${encodeURIComponent(riskQuery)}`, { cache: 'no-store' })
          .then((r) => r.json())
          .then((j) => {
            if (j?.success && j?.risks) {
              setPortfolioRisks(j.risks);
            }
          })
          .catch(() => {});
      }
    } else {
      setSectorMap({});
      setPortfolioRisks({});
    }
  }, [portfolio]);

  async function fetchQuotes() {
    setIsRefreshing(true);
    try {
      const tickers = Array.from(new Set(portfolio.map(p => p.ticker.toUpperCase())));
      // Query portfolio tickers or query USDKRW=X for live FX rate
      const queryParam = tickers.length > 0 ? tickers.join(',') : 'USDKRW=X';

      const res = await fetch(`/api/quote?tickers=${encodeURIComponent(queryParam)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.quotes) {
          setQuotes(json.quotes);
        }
        if (json.usdKrwRate && typeof json.usdKrwRate === 'number' && json.usdKrwRate > 500) {
          setUsdKrwRate(Math.round(json.usdKrwRate * 10) / 10);
        }
      }
    } catch (err) {
      console.error('Quote fetch error:', err);
    } finally {
      setIsRefreshing(false);
      setQuotesLoaded(true);
    }
  }

  const isSummaryLoading =
    loading || (portfolio.length > 0 && !quotesLoaded && Object.keys(quotes).length === 0);

  async function lookupSingleTickerPrice(symbol: string, shouldAutofill: boolean) {
    const clean = symbol.trim().toUpperCase();
    if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) {
      setLivePreviewQuote(null);
      return;
    }
    setFetchingPrice(true);
    try {
      const res = await fetch(`/api/quote?tickers=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const data = await res.json();
        const q = data?.quotes?.[clean];
        if (q && typeof q.curPrice === 'number' && q.curPrice > 0) {
          setLivePreviewQuote({
            ticker: clean,
            curPrice: q.curPrice,
            dayChangePct: Number(q.dayChangePct || 0),
          });
          if (shouldAutofill) {
            setNewBuyPrice(q.curPrice.toString());
          }
          return;
        }
      }
      setLivePreviewQuote(null);
    } catch {
      setLivePreviewQuote(null);
    } finally {
      setFetchingPrice(false);
    }
  }

  // Autocomplete search when typing ticker or Korean/English stock name
  useEffect(() => {
    if (!isAddModalOpen) return;
    const q = newTicker.trim();
    if (!q) {
      setTickerSuggestions([]);
      setSearchingTickers(false);
      setHighlightedIdx(0);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingTickers(true);
      try {
        const res = await fetch(`/api/ticker-search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.results)) {
            setTickerSuggestions(data.results);
            setHighlightedIdx(0);
          }
        }
      } catch {
        // ignore search errors
      } finally {
        setSearchingTickers(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [newTicker, isAddModalOpen]);

  // Auto fetch single ticker price when typed (supports 1-letter tickers like V, O, F, T)
  useEffect(() => {
    if (!isAddModalOpen) return;
    const clean = newTicker.trim().toUpperCase();
    if (!/^[A-Z0-9.\-]{1,12}$/.test(clean)) {
      setLivePreviewQuote(null);
      return;
    }
    const t = setTimeout(() => {
      lookupSingleTickerPrice(clean, !isManualBuyPrice);
    }, 450);
    return () => clearTimeout(t);
  }, [newTicker, isAddModalOpen, isManualBuyPrice]);

  function openAddModal() {
    setAddError('');
    setNewTicker('');
    setNewShares('');
    setNewBuyPrice('');
    setNewBuyDate(getKstTodayStr());
    setNewNotes('');
    setIsManualBuyPrice(false);
    setIsManualNotes(false);
    setLivePreviewQuote(null);
    setShowTickerDropdown(false);
    setMergeExistingOnAdd(true);
    setIsAddModalOpen(true);
  }

  const existingMatchingItem = useMemo(() => {
    const clean = newTicker.trim().toUpperCase();
    if (!clean) return null;
    return portfolio.find((p) => p.ticker.toUpperCase() === clean) || null;
  }, [newTicker, portfolio]);

  const mergePreview = useMemo(() => {
    if (!existingMatchingItem) return null;
    const addSh = parseFloat(newShares);
    const addPx = parseFloat(newBuyPrice);
    if (!Number.isFinite(addSh) || addSh <= 0 || !Number.isFinite(addPx) || addPx <= 0) {
      return null;
    }
    const totalShares = Math.round((existingMatchingItem.shares + addSh) * 1_000_000) / 1_000_000;
    const avgPrice =
      Math.round(
        ((existingMatchingItem.shares * existingMatchingItem.buy_price + addSh * addPx) / totalShares) * 10000
      ) / 10000;
    return { totalShares, avgPrice };
  }, [existingMatchingItem, newShares, newBuyPrice]);

  function selectTickerOption(opt: TickerSearchOption) {
    setNewTicker(opt.symbol);
    setShowTickerDropdown(false);
    setAddError('');
    setIsManualBuyPrice(false);
    if (!isManualNotes) {
      setNewNotes(opt.koName ? `${opt.name} (${opt.koName})` : opt.name);
    }
    lookupSingleTickerPrice(opt.symbol, true);
  }

  // Handle Add Stock
  async function handleAddStock(e: React.FormEvent) {
    e.preventDefault();
    setAddError('');

    let cleanTicker = newTicker.trim().toUpperCase();
    // If user typed Korean stock name and hit submit without clicking dropdown, resolve exact/single suggestion
    if (/[가-힣]/.test(newTicker) || !/^[A-Z0-9.\-=^]{1,12}$/.test(cleanTicker)) {
      if (tickerSuggestions.length === 1) {
        cleanTicker = tickerSuggestions[0].symbol;
        setNewTicker(cleanTicker);
      } else {
        setAddError('종목 검색 목록에서 추가할 미국 주식(영문 티커)을 선택해 주세요.');
        setShowTickerDropdown(true);
        return;
      }
    }

    const sharesVal = parseFloat(newShares);
    const buyPriceVal = parseFloat(newBuyPrice);
    if (!Number.isFinite(sharesVal) || sharesVal <= 0) {
      setAddError('보유 수량은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    if (!Number.isFinite(buyPriceVal) || buyPriceVal <= 0) {
      setAddError('매수 단가($)는 0보다 큰 숫자로 입력해 주세요.');
      return;
    }

    setSaving(true);
    const matchedOpt = tickerSuggestions.find((x) => x.symbol === cleanTicker);
    const existingMatch = portfolio.find((p) => p.ticker.toUpperCase() === cleanTicker) || null;
    const buyDateIso = buyDateToIso(newBuyDate);

    if (mergeExistingOnAdd && existingMatch) {
      const mergedShares = Math.round((existingMatch.shares + sharesVal) * 1_000_000) / 1_000_000;
      const mergedBuyPrice =
        Math.round(
          ((existingMatch.shares * existingMatch.buy_price + sharesVal * buyPriceVal) / mergedShares) * 10000
        ) / 10000;
      const mergedNotes =
        newNotes.trim() || existingMatch.notes || formatStockLabel(cleanTicker, matchedOpt?.name) || undefined;
      const mergedCreatedAt =
        existingMatch.created_at && existingMatch.created_at < buyDateIso
          ? existingMatch.created_at
          : buyDateIso;

      if (user && !existingMatch.id.startsWith('local-')) {
        try {
          const { data, error } = await supabase
            .from('user_portfolios')
            .update({
              shares: mergedShares,
              buy_price: mergedBuyPrice,
              notes: mergedNotes,
              created_at: mergedCreatedAt,
            })
            .eq('id', existingMatch.id)
            .select()
            .single();

          if (error || !data) {
            setAddError(error?.message || '종목 합산 저장 중 오류가 발생했습니다.');
            setSaving(false);
            return;
          }
          setPortfolio((prev) => prev.map((p) => (p.id === existingMatch.id ? data : p)));
        } catch (err) {
          console.error('Merge stock error:', err);
          setAddError('서버 통신 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
          setSaving(false);
          return;
        }
      } else {
        setPortfolio((prev) => {
          const next = prev.map((p) =>
            p.id === existingMatch.id
              ? { ...p, shares: mergedShares, buy_price: mergedBuyPrice, notes: mergedNotes, created_at: mergedCreatedAt }
              : p
          );
          if (typeof window !== 'undefined') {
            localStorage.setItem('deepalgo_portfolio', JSON.stringify(next));
          }
          return next;
        });
      }

      setNewTicker('');
      setNewShares('');
      setNewBuyPrice('');
      setNewBuyDate(getKstTodayStr());
      setNewNotes('');
      setIsManualBuyPrice(false);
      setLivePreviewQuote(null);
      setShowTickerDropdown(false);
      setIsAddModalOpen(false);
      setSaving(false);
      return;
    }

    const item = {
      ticker: cleanTicker,
      shares: sharesVal,
      buy_price: buyPriceVal,
      notes: newNotes.trim() || formatStockLabel(cleanTicker, matchedOpt?.name) || undefined,
      created_at: buyDateIso,
    };

    if (user) {
      try {
        const { data, error } = await supabase
          .from('user_portfolios')
          .insert({
            user_id: user.id,
            ticker: item.ticker,
            shares: item.shares,
            buy_price: item.buy_price,
            notes: item.notes,
            created_at: item.created_at,
          })
          .select()
          .single();

        if (error || !data) {
          setAddError(error?.message || '종목 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
          setSaving(false);
          return;
        }
        setPortfolio(prev => [data, ...prev]);
      } catch (err) {
        console.error('Save stock error:', err);
        setAddError('서버 통신 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
        setSaving(false);
        return;
      }
    } else {
      // Local mode with localStorage persistence
      const newItem = { id: `local-${Date.now()}`, ...item };
      setPortfolio(prev => {
        const next = [newItem, ...prev];
        if (typeof window !== 'undefined') {
          localStorage.setItem('deepalgo_portfolio', JSON.stringify(next));
        }
        return next;
      });
    }

    setNewTicker('');
    setNewShares('');
    setNewBuyPrice('');
    setNewNotes('');
    setIsManualBuyPrice(false);
    setLivePreviewQuote(null);
    setShowTickerDropdown(false);
    setIsAddModalOpen(false);
    setSaving(false);
  }

  // Handle Delete Stock
  async function handleDeleteStock(id: string) {
    if (!confirm('이 종목을 포트폴리오에서 삭제하시겠습니까?')) return;

    if (user && !id.startsWith('local-')) {
      try {
        const { error } = await supabase
          .from('user_portfolios')
          .delete()
          .eq('id', id);
        if (error) {
          console.error('Delete error:', error);
          alert('종목 삭제 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
          return;
        }
      } catch (e) {
        console.error('Delete error:', e);
        alert('종목 삭제 중 통신 오류가 발생했습니다.');
        return;
      }
    }
    setPortfolio(prev => {
      const next = prev.filter(p => p.id !== id);
      if (!user && typeof window !== 'undefined') {
        localStorage.setItem('deepalgo_portfolio', JSON.stringify(next));
      }
      return next;
    });
  }

  function openEditModal(item: PortfolioItem) {
    setEditingItem(item);
    setEditShares(String(item.shares));
    setEditBuyPrice(String(item.buy_price));
    setEditBuyDate(formatIsoToKstDate(item.created_at));
    setEditNotes(item.notes || '');
    setEditError('');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setEditError('');

    const sharesVal = parseFloat(editShares);
    const buyPriceVal = parseFloat(editBuyPrice);
    if (!Number.isFinite(sharesVal) || sharesVal <= 0) {
      setEditError('보유 수량은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    if (!Number.isFinite(buyPriceVal) || buyPriceVal <= 0) {
      setEditError('매수 단가($)는 0보다 큰 숫자로 입력해 주세요.');
      return;
    }

    setEditSaving(true);
    const cleanNotes = editNotes.trim() || formatStockLabel(editingItem.ticker) || undefined;
    const updatedCreatedAt = editBuyDate ? buyDateToIso(editBuyDate) : editingItem.created_at;

    if (user && !editingItem.id.startsWith('local-')) {
      try {
        const { data, error } = await supabase
          .from('user_portfolios')
          .update({
            shares: sharesVal,
            buy_price: buyPriceVal,
            notes: cleanNotes,
            ...(updatedCreatedAt ? { created_at: updatedCreatedAt } : {}),
          })
          .eq('id', editingItem.id)
          .select()
          .single();

        if (error || !data) {
          setEditError(error?.message || '종목 수정 중 오류가 발생했습니다.');
          setEditSaving(false);
          return;
        }
        setPortfolio((prev) => prev.map((p) => (p.id === editingItem.id ? data : p)));
      } catch (err) {
        console.error('Update stock error:', err);
        setEditError('서버 통신 중 오류가 발생했습니다.');
        setEditSaving(false);
        return;
      }
    } else {
      setPortfolio((prev) => {
        const next = prev.map((p) =>
          p.id === editingItem.id
            ? { ...p, shares: sharesVal, buy_price: buyPriceVal, notes: cleanNotes, created_at: updatedCreatedAt }
            : p
        );
        if (typeof window !== 'undefined') {
          localStorage.setItem('deepalgo_portfolio', JSON.stringify(next));
        }
        return next;
      });
    }

    setEditSaving(false);
    setEditingItem(null);
  }

  function openSellModal(item: PortfolioItem) {
    const q = quotes[item.ticker.toUpperCase()];
    const defaultSellPrice = q && q.curPrice > 0 ? q.curPrice : item.buy_price;
    setSellingItem(item);
    setSellShares(String(item.shares));
    setSellPrice(String(defaultSellPrice));
    setSellDate(getKstTodayStr());
    setSellReason(defaultSellPrice >= item.buy_price ? '익절 완료' : '손절 기준 이탈');
    setSellNotes('');
    setSellError('');
  }

  async function handleConfirmSell(e: React.FormEvent) {
    e.preventDefault();
    if (!sellingItem) return;
    setSellError('');

    const sharesVal = parseFloat(sellShares);
    const priceVal = parseFloat(sellPrice);
    if (!Number.isFinite(sharesVal) || sharesVal <= 0) {
      setSellError('매도 수량은 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    if (sharesVal > sellingItem.shares + 1e-6) {
      setSellError(`보유 수량(${sellingItem.shares.toLocaleString()}주)을 초과하여 매도할 수 없습니다.`);
      return;
    }
    if (!Number.isFinite(priceVal) || priceVal <= 0) {
      setSellError('매도 단가($)는 0보다 큰 숫자로 입력해 주세요.');
      return;
    }

    const isFullSell = sharesVal >= sellingItem.shares - 1e-6;
    const actualSellShares = isFullSell ? sellingItem.shares : Math.round(sharesVal * 1_000_000) / 1_000_000;
    const remainingShares = Math.max(0, Math.round((sellingItem.shares - actualSellShares) * 1_000_000) / 1_000_000);
    const realizedPnlUsd = Math.round((priceVal - sellingItem.buy_price) * actualSellShares * 100) / 100;
    const realizedPct =
      sellingItem.buy_price > 0
        ? Math.round(((priceVal - sellingItem.buy_price) / sellingItem.buy_price) * 10000) / 100
        : 0;

    setSellSaving(true);

    if (user && !sellingItem.id.startsWith('local-')) {
      try {
        if (isFullSell || remainingShares <= 1e-6) {
          const { error } = await supabase.from('user_portfolios').delete().eq('id', sellingItem.id);
          if (error) {
            setSellError(error.message || '매도 처리 중 오류가 발생했습니다.');
            setSellSaving(false);
            return;
          }
          setPortfolio((prev) => prev.filter((p) => p.id !== sellingItem.id));
        } else {
          const { data, error } = await supabase
            .from('user_portfolios')
            .update({ shares: remainingShares })
            .eq('id', sellingItem.id)
            .select()
            .single();
          if (error || !data) {
            setSellError(error?.message || '부분 매도 수량 업데이트 중 오류가 발생했습니다.');
            setSellSaving(false);
            return;
          }
          setPortfolio((prev) => prev.map((p) => (p.id === sellingItem.id ? data : p)));
        }
      } catch (err) {
        console.error('Sell stock error:', err);
        setSellError('서버 통신 중 오류가 발생했습니다.');
        setSellSaving(false);
        return;
      }
    } else {
      setPortfolio((prev) => {
        const next =
          isFullSell || remainingShares <= 1e-6
            ? prev.filter((p) => p.id !== sellingItem.id)
            : prev.map((p) => (p.id === sellingItem.id ? { ...p, shares: remainingShares } : p));
        if (typeof window !== 'undefined') {
          localStorage.setItem('deepalgo_portfolio', JSON.stringify(next));
        }
        return next;
      });
    }

    const record: ClosedTradeRecord = {
      id: `closed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ticker: sellingItem.ticker.toUpperCase(),
      company_name: sellingItem.notes || formatStockLabel(sellingItem.ticker),
      shares: actualSellShares,
      buy_price: sellingItem.buy_price,
      sell_price: priceVal,
      realized_pnl_usd: realizedPnlUsd,
      realized_pct: realizedPct,
      exit_date: sellDate || getKstTodayStr(),
      reason: sellReason || '자율 매도',
      notes: sellNotes.trim() || undefined,
      created_at: new Date().toISOString(),
    };
    persistClosedTrades([record, ...closedTrades], user?.id);

    setSellSaving(false);
    setSellingItem(null);
  }

  function handleDeleteClosedTrade(id: string) {
    if (!confirm('이 청산 매매 기록을 일지에서 삭제하시겠습니까?')) return;
    persistClosedTrades(
      closedTrades.filter((t) => t.id !== id),
      user?.id
    );
  }

  function handleExportClosedCsv() {
    if (closedTrades.length === 0) return;
    const header = ['청산일', '티커', '종목명', '수량', '매수단가($)', '매도단가($)', '실현손익($)', '수익률(%)', '사유', '메모'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = closedTrades.map((t) =>
      [
        t.exit_date,
        t.ticker,
        t.company_name || '',
        t.shares,
        t.buy_price.toFixed(4),
        t.sell_price.toFixed(4),
        t.realized_pnl_usd.toFixed(2),
        t.realized_pct.toFixed(2),
        t.reason,
        t.notes || '',
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [header.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepalgo_closed_trades_${getKstTodayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const closedSummary = useMemo(() => {
    const count = closedTrades.length;
    if (count === 0) {
      return {
        count: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        totalRealizedUsd: 0,
        avgPct: 0,
        payoff: '0.00',
      };
    }
    const wins = closedTrades.filter((t) => t.realized_pnl_usd > 0);
    const losses = closedTrades.filter((t) => t.realized_pnl_usd < 0);
    const totalRealizedUsd = closedTrades.reduce((acc, t) => acc + t.realized_pnl_usd, 0);
    const avgPct = closedTrades.reduce((acc, t) => acc + t.realized_pct, 0) / count;
    const avgWinPct = wins.length > 0 ? wins.reduce((a, b) => a + b.realized_pct, 0) / wins.length : 0;
    const avgLossPct =
      losses.length > 0 ? Math.abs(losses.reduce((a, b) => a + b.realized_pct, 0) / losses.length) : 0;
    const payoff = avgLossPct > 0 ? (avgWinPct / avgLossPct).toFixed(2) : avgWinPct > 0 ? '∞' : '0.00';

    return {
      count,
      wins: wins.length,
      losses: losses.length,
      winRate: (wins.length / count) * 100,
      totalRealizedUsd,
      avgPct,
      payoff,
    };
  }, [closedTrades]);

  const handleChipClick = (ticker: string) => {
    setNewTicker(ticker);
    setShowTickerDropdown(false);
    setAddError('');
    setIsManualBuyPrice(false);
    if (!isManualNotes) {
      setNewNotes(formatStockLabel(ticker));
    }
    lookupSingleTickerPrice(ticker, true);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setPortfolio(DEMO_PORTFOLIO);
  };

  // Calculations: Total Portfolio PnL & Currency Conversion
  const calculations = useMemo(() => {
    let totalInvestedUsd = 0;
    let totalCurrentUsd = 0;

    const rows = portfolio.map(item => {
      const q = quotes[item.ticker.toUpperCase()];
      const hasValidQuote = Boolean(q && typeof q.curPrice === 'number' && q.curPrice > 0);
      const curPrice = hasValidQuote ? q.curPrice : item.buy_price;
      const prevClose = hasValidQuote && q.prevClose > 0 ? q.prevClose : item.buy_price;
      const investedUsd = item.shares * item.buy_price;
      const currentUsd = item.shares * curPrice;
      const pnlUsd = currentUsd - investedUsd;
      const pnlPct = investedUsd > 0 ? (pnlUsd / investedUsd) * 100 : 0;
      const dayChangePct = hasValidQuote ? q.dayChangePct : 0;

      totalInvestedUsd += investedUsd;
      totalCurrentUsd += currentUsd;

      return {
        ...item,
        curPrice,
        investedUsd,
        currentUsd,
        pnlUsd,
        pnlPct,
        dayChangePct,
      };
    });

    const totalPnlUsd = totalCurrentUsd - totalInvestedUsd;
    const totalPnlPct = totalInvestedUsd > 0 ? (totalPnlUsd / totalInvestedUsd) * 100 : 0;

    const totalInvestedKrw = totalInvestedUsd * usdKrwRate;
    const totalCurrentKrw = totalCurrentUsd * usdKrwRate;
    const totalPnlKrw = totalPnlUsd * usdKrwRate;

    return {
      rows,
      totalInvestedUsd,
      totalCurrentUsd,
      totalInvestedKrw,
      totalCurrentKrw,
      totalPnlUsd,
      totalPnlKrw,
      totalPnlPct
    };
  }, [portfolio, quotes, usdKrwRate]);

  // Sector concentration breakdown (only active when portfolio has holdings)
  const sectorBreakdown = useMemo(() => {
    if (calculations.rows.length === 0 || calculations.totalCurrentUsd <= 0) {
      return [];
    }
    const totals = new Map<string, number>();
    calculations.rows.forEach((row) => {
      const sec = sectorMap[row.ticker.toUpperCase()] || '분류 중';
      totals.set(sec, (totals.get(sec) || 0) + row.currentUsd);
    });
    const palette = ['#059669', '#0EA5E9', '#F59E0B', '#8B5CF6', '#EC4899', '#64748B'];
    return Array.from(totals.entries())
      .map(([sector, usd]) => ({
        sector,
        usd,
        pct: Math.round((usd / calculations.totalCurrentUsd) * 1000) / 10,
      }))
      .sort((a, b) => b.usd - a.usd)
      .map((item, idx) => ({ ...item, color: palette[idx % palette.length] }));
  }, [calculations.rows, calculations.totalCurrentUsd, sectorMap]);

  // Auto-save today's weekday KST equity snapshot for logged-in users (skipping Sat/Sun and invalid/unavailable quotes)
  useEffect(() => {
    if (!user || portfolio.length === 0 || Object.keys(quotes).length === 0) return;
    const allQuotesValid = portfolio.every((item) => {
      const q = quotes[item.ticker.toUpperCase()];
      return q && typeof q.curPrice === 'number' && q.curPrice > 0;
    });
    if (!allQuotesValid || calculations.totalCurrentUsd <= 0) return;
    const todayKst = getKstWeekdaySnapshotDate();
    const snap: EquitySnapshot = {
      snapshot_date: todayKst,
      total_equity_usd: Math.round(calculations.totalCurrentUsd * 100) / 100,
      invested_usd: Math.round(calculations.totalInvestedUsd * 100) / 100,
      pnl_usd: Math.round(calculations.totalPnlUsd * 100) / 100,
      pnl_pct: Math.round(calculations.totalPnlPct * 100) / 100,
      usd_krw_rate: usdKrwRate,
    };

    setEquitySnapshots((prev) => {
      const filtered = prev.filter((item) => item.snapshot_date !== todayKst && isWeekdayDateStr(item.snapshot_date));
      const next = [...filtered, snap].sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
      try {
        localStorage.setItem(`deepalgo_equity_snapshots_${user.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });

    supabase
      .from('user_equity_snapshots')
      .upsert(
        {
          user_id: user.id,
          ...snap,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,snapshot_date' }
      )
      .then(() => {});
  }, [user, portfolio.length, calculations.totalCurrentUsd, calculations.totalInvestedUsd, calculations.totalPnlUsd, calculations.totalPnlPct, usdKrwRate]);

  // Automatically backfill missing weekday equity snapshots using historical closes
  useEffect(() => {
    if (!user || portfolio.length === 0 || equitySnapshots.length === 0) return;
    const todayKst = getKstWeekdaySnapshotDate();
    const sorted = [...equitySnapshots].sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
    const firstDate = sorted[0]?.snapshot_date;
    if (!firstDate || firstDate >= todayKst) return;

    const existingDates = new Set(sorted.map((s) => s.snapshot_date));
    const missingWeekdays: string[] = [];
    let cursor = new Date(`${firstDate}T00:00:00Z`);
    const endDt = new Date(`${todayKst}T00:00:00Z`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);

    while (cursor < endDt && missingWeekdays.length < 45) {
      const dStr = cursor.toISOString().slice(0, 10);
      if (isWeekdayDateStr(dStr) && !existingDates.has(dStr)) {
        missingWeekdays.push(dStr);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    if (missingWeekdays.length === 0) return;
    const runKey = `${user.id}|${firstDate}|${missingWeekdays.join(',')}`;
    if (backfillAttemptedRef.current.has(runKey)) return;
    backfillAttemptedRef.current.add(runKey);

    let cancelled = false;
    async function backfill() {
      try {
        const tickers = Array.from(new Set(portfolio.map((p) => p.ticker.toUpperCase())));
        const res = await fetch(`/api/historical-closes?tickers=${encodeURIComponent(tickers.join(','))}`);
        if (!res.ok) return;
        const json = await res.json();
        const closes: Record<string, Record<string, number>> = json?.closes || {};
        const fxMap: Record<string, number> = json?.fx || {};

        const toKstDate = (iso?: string) => {
          if (!iso) return firstDate;
          try {
            return new Intl.DateTimeFormat('en-CA', {
              timeZone: 'Asia/Seoul',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(new Date(iso));
          } catch {
            return firstDate;
          }
        };

        const findCloseOnOrBefore = (map: Record<string, number> | undefined, d: string): number | null => {
          if (!map) return null;
          if (map[d]) return map[d];
          const ks = Object.keys(map).sort();
          for (let i = ks.length - 1; i >= 0; i--) {
            if (ks[i] <= d) return map[ks[i]];
          }
          return null;
        };

        const built: EquitySnapshot[] = [];
        for (const d of missingWeekdays) {
          const held = portfolio.filter((item) => toKstDate(item.created_at) <= d);
          if (held.length === 0) continue;
          // Only record days where at least one held ticker actually had a US session close (skips US holidays)
          const hasMarketBar = held.some((item) => Boolean(closes[item.ticker.toUpperCase()]?.[d]));
          if (!hasMarketBar) continue;

          let eqUsd = 0;
          let invUsd = 0;
          held.forEach((item) => {
            const c = findCloseOnOrBefore(closes[item.ticker.toUpperCase()], d) ?? item.buy_price;
            invUsd += item.shares * item.buy_price;
            eqUsd += item.shares * c;
          });
          const pnlUsd = eqUsd - invUsd;
          const pnlPct = invUsd > 0 ? (pnlUsd / invUsd) * 100 : 0;
          const dayFx = findCloseOnOrBefore(fxMap, d) ?? usdKrwRate;

          built.push({
            snapshot_date: d,
            total_equity_usd: Math.round(eqUsd * 100) / 100,
            invested_usd: Math.round(invUsd * 100) / 100,
            pnl_usd: Math.round(pnlUsd * 100) / 100,
            pnl_pct: Math.round(pnlPct * 100) / 100,
            usd_krw_rate: Math.round(dayFx * 10) / 10,
          });
        }

        if (cancelled || built.length === 0) return;

        setEquitySnapshots((prev) => {
          const byDate = new Map(prev.map((s) => [s.snapshot_date, s]));
          built.forEach((b) => {
            if (!byDate.has(b.snapshot_date)) byDate.set(b.snapshot_date, b);
          });
          const next = Array.from(byDate.values()).sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
          try {
            localStorage.setItem(`deepalgo_equity_snapshots_${user.id}`, JSON.stringify(next));
          } catch {}
          return next;
        });

        await supabase
          .from('user_equity_snapshots')
          .upsert(
            built.map((b) => ({
              user_id: user.id,
              ...b,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'user_id,snapshot_date' }
          );
      } catch (err) {
        console.warn('Backfill warning:', err);
      }
    }
    backfill();
    return () => {
      cancelled = true;
    };
  }, [user, portfolio, equitySnapshots, usdKrwRate]);

  // Build smooth SVG chart points from equitySnapshots (+ optional SPY benchmark overlay & MDD metrics)
  const equityChart = useMemo(() => {
    const rawPts: {
      dateKey: string;
      label: string;
      value: number;
      spyValue: number | null;
      spyRetPct: number | null;
    }[] = [];
    const mul = currencyMode === 'KRW' ? usdKrwRate : 1;
    const rangeLimit = DASH_RANGE_DAYS[chartRange];
    const activeSnaps =
      rangeLimit && equitySnapshots.length > rangeLimit
        ? equitySnapshots.slice(-rangeLimit)
        : equitySnapshots;

    if (activeSnaps.length === 1) {
      const only = activeSnaps[0];
      rawPts.push({
        dateKey: only.snapshot_date,
        label: '투자원금',
        value: chartMetric === 'equity' ? only.invested_usd * mul : 0,
        spyValue: null,
        spyRetPct: null,
      });
      rawPts.push({
        dateKey: only.snapshot_date,
        label: only.snapshot_date.slice(5),
        value: chartMetric === 'equity' ? only.total_equity_usd * mul : only.pnl_usd * mul,
        spyValue: null,
        spyRetPct: null,
      });
    } else if (activeSnaps.length > 1) {
      activeSnaps.forEach((s) => {
        rawPts.push({
          dateKey: s.snapshot_date,
          label: s.snapshot_date.slice(5),
          value: chartMetric === 'equity' ? s.total_equity_usd * mul : s.pnl_usd * mul,
          spyValue: null,
          spyRetPct: null,
        });
      });
    }

    // Calculate MDD & Current Drawdown across active snapshots
    let runningPeak = 0;
    let maxDrawdownPct = 0;
    let currentDrawdownPct = 0;
    activeSnaps.forEach((s) => {
      const eq = s.total_equity_usd;
      if (eq > runningPeak) runningPeak = eq;
      if (runningPeak > 0) {
        const dd = ((eq - runningPeak) / runningPeak) * 100;
        if (dd < maxDrawdownPct) maxDrawdownPct = dd;
        currentDrawdownPct = dd;
      }
    });
    maxDrawdownPct = Math.round(maxDrawdownPct * 100) / 100;
    currentDrawdownPct = Math.round(currentDrawdownPct * 100) / 100;

    if (rawPts.length < 2) {
      return {
        hasData: false,
        linePath: '',
        areaPath: '',
        spyLinePath: '',
        hasSpyLine: false,
        latestDiffPctPt: null as number | null,
        userRangeRetPct: null as number | null,
        spyRangeRetPct: null as number | null,
        maxDrawdownPct: 0,
        currentDrawdownPct: 0,
        coords: [] as [number, number][],
        spyCoords: [] as [number, number][],
        points: rawPts,
        yTicks: [] as { y: number; text: string }[],
        xTicks: [] as { x: number; label: string; anchor: 'start' | 'middle' | 'end' }[],
        chartWidth: 644,
        plotBottom: 158,
        padTop: 20,
      };
    }

    // Compute hypothetical SPY benchmark curve anchored to the user's starting capital in selected range
    const spyKeys = Object.keys(spyHistory).sort();
    const findSpyClose = (dateKey: string): number | null => {
      if (!dateKey || spyKeys.length === 0) return null;
      if (spyHistory[dateKey]) return spyHistory[dateKey];
      for (let i = spyKeys.length - 1; i >= 0; i--) {
        if (spyKeys[i] <= dateKey) return spyHistory[spyKeys[i]];
      }
      return spyHistory[spyKeys[0]];
    };

    const firstSnap = activeSnaps[0];
    const baseCapital =
      ((firstSnap?.invested_usd && firstSnap.invested_usd > 0)
        ? firstSnap.invested_usd
        : (firstSnap?.total_equity_usd || 0)) * mul;
    const baseSpy = findSpyClose(rawPts[0].dateKey);

    let hasSpyLine = false;
    let latestDiffPctPt: number | null = null;
    let userRangeRetPct: number | null = null;
    let spyRangeRetPct: number | null = null;

    if (activeSnaps.length > 1) {
      const lastSnap = activeSnaps[activeSnaps.length - 1];
      const depositChanged = Math.abs(lastSnap.invested_usd - firstSnap.invested_usd) > 1;
      userRangeRetPct = Math.round(
        (depositChanged
          ? lastSnap.pnl_pct
          : firstSnap.total_equity_usd > 0
            ? ((lastSnap.total_equity_usd / firstSnap.total_equity_usd) - 1) * 100
            : lastSnap.pnl_pct) * 100
      ) / 100;
    }

    if (showSpyBenchmark && baseSpy && baseSpy > 0 && baseCapital > 0) {
      rawPts.forEach((p) => {
        const sc = findSpyClose(p.dateKey);
        if (sc && sc > 0) {
          const spyRet = sc / baseSpy - 1;
          p.spyRetPct = spyRet * 100;
          p.spyValue = chartMetric === 'equity' ? baseCapital * (1 + spyRet) : baseCapital * spyRet;
        }
      });
      hasSpyLine = rawPts.every((p) => p.spyValue !== null);
      if (hasSpyLine && activeSnaps.length > 1) {
        spyRangeRetPct = Math.round((rawPts[rawPts.length - 1].spyRetPct ?? 0) * 100) / 100;
        if (userRangeRetPct !== null) {
          latestDiffPctPt = Math.round((userRangeRetPct - spyRangeRetPct) * 100) / 100;
        }
      }
    }

    const chartWidth = Math.max(644, (rawPts.length - 1) * 58 + 44);
    const h = 190;
    const padLeft = 20;
    const padRight = 24;
    const padTop = 20;
    const padBottom = 32;
    const plotBottom = h - padBottom;
    const allVals = rawPts.map((p) => p.value);
    if (hasSpyLine) {
      rawPts.forEach((p) => {
        if (p.spyValue !== null) allVals.push(p.spyValue);
      });
    }
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    let minVal = rawMin;
    let maxVal = rawMax;
    if (Math.abs(rawMax - rawMin) < (currencyMode === 'KRW' ? 10 : 0.01)) {
      const center = (rawMin + rawMax) / 2;
      const delta = Math.max(Math.abs(center) * 0.01, currencyMode === 'KRW' ? 1000 : 1);
      minVal = center - delta;
      maxVal = center + delta;
    }
    const span = Math.max(1e-6, maxVal - minVal);

    const coords: [number, number][] = rawPts.map((p, idx) => {
      const x = padLeft + (idx / (rawPts.length - 1)) * (chartWidth - padLeft - padRight);
      const y = plotBottom - ((p.value - minVal) / span) * (plotBottom - padTop);
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    });

    const spyCoords: [number, number][] = hasSpyLine
      ? rawPts.map((p, idx) => {
          const x = padLeft + (idx / (rawPts.length - 1)) * (chartWidth - padLeft - padRight);
          const y = plotBottom - (((p.spyValue ?? 0) - minVal) / span) * (plotBottom - padTop);
          return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
        })
      : [];

    const linePath = smoothSvgPath(coords);
    const areaPath = `${linePath} L${coords[coords.length - 1][0]},${plotBottom} L${coords[0][0]},${plotBottom} Z`;
    const spyLinePath = smoothSvgPath(spyCoords);

    const fmtTick = (v: number) => {
      if (currencyMode === 'KRW') {
        const sign = v < 0 ? '-' : '';
        return `${sign}₩${Math.round(Math.abs(v)).toLocaleString()}`;
      }
      const sign = v < 0 ? '-' : '';
      return `${sign}$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    };

    const yTicks = [
      { y: padTop, text: fmtTick(maxVal) },
      { y: (padTop + plotBottom) / 2, text: fmtTick((maxVal + minVal) / 2) },
      { y: plotBottom, text: fmtTick(minVal) },
    ];

    const xTicks = rawPts.map((pt, idx) => ({
      x: coords[idx][0],
      label: pt.label,
      anchor: (idx === 0 ? 'start' : idx === rawPts.length - 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end',
    }));

    return {
      hasData: true,
      linePath,
      areaPath,
      spyLinePath,
      hasSpyLine,
      latestDiffPctPt,
      userRangeRetPct,
      spyRangeRetPct,
      maxDrawdownPct,
      currentDrawdownPct,
      coords,
      spyCoords,
      points: rawPts,
      yTicks,
      xTicks,
      chartWidth,
      plotBottom,
      padTop,
    };
  }, [equitySnapshots, chartMetric, chartRange, currencyMode, usdKrwRate, spyHistory, showSpyBenchmark]);

  useEffect(() => {
    if (chartScrollRef.current && equityChart.hasData) {
      chartScrollRef.current.scrollLeft = chartScrollRef.current.scrollWidth;
    }
  }, [equityChart.hasData, equityChart.chartWidth]);

  async function handleReissueInviteLink() {
    if (reissuingInvite) return;
    setReissuingInvite(true);
    setReissueMessage('');
    try {
      const res = await fetch('/api/telegram/reissue', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data?.success && data?.inviteLink) {
        setInviteLink(data.inviteLink);
        setReissueMessage('새 24시간 1회용 입장 링크가 발급되었습니다.');
      } else {
        setReissueMessage(data?.error || '링크 재발급에 실패했습니다.');
      }
    } catch {
      setReissueMessage('서버 연결 중 오류가 발생했습니다.');
    } finally {
      setReissuingInvite(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF9F5]">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  // STRICT MEMBERSHIP GATING: GUESTS MUST SIGN UP TO ACCESS
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col justify-between relative overflow-hidden font-sans bg-[#FBF9F5] text-[#1C1917]">
        <header className="p-4 sm:p-6 flex items-center justify-between max-w-7xl mx-auto w-full border-b border-[#E8E2D8] bg-[#FBF9F5]/90 backdrop-blur-xl">
          <Link 
            href="/" 
            className="inline-flex items-center gap-1.5 text-xs transition-colors border border-[#E8E2D8] bg-white text-[#1C1917] hover:bg-[#F5EFE6] px-3.5 py-2 rounded-xl shadow-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>메인으로 돌아가기</span>
          </Link>
          <div className="flex items-center gap-2">
            <img src="/deepalgo_logo.png" alt="DeepAlgo" className="w-6 h-6 rounded-lg object-contain shadow-sm" />
            <span className="font-extrabold text-lg tracking-tight text-[#1C1917]">
              DeepAlgo
            </span>
            <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              Members Only
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="relative w-full max-w-md p-8 sm:p-10 rounded-3xl border border-[#E8E2D8] bg-white shadow-xl text-center space-y-6">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-500" />
            
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto shadow-md">
              <Lock className="w-8 h-8 animate-pulse" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>회원 전용 서비스</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C1917] break-keep">
                회원가입 후 이용할 수 있습니다
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed max-w-sm mx-auto text-[#57534E] break-keep">
                딥알고 공식 시그널 매칭 및 실시간 미국주식 평가손익 계산기는 
                <strong className="text-emerald-700 font-bold"> 1초 무료 회원가입 후 로그인</strong>하시면 바로 열립니다.
              </p>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                onClick={() => { setAuthMode('signup'); setIsAuthModalOpen(true); }}
                className="w-full py-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 font-black text-sm transition shadow-lg shadow-emerald-500/25 active:scale-98 cursor-pointer flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>1초 무료 회원가입하고 시작하기</span>
              </button>

              <button
                onClick={() => { setAuthMode('login'); setIsAuthModalOpen(true); }}
                className="w-full py-3.5 rounded-xl border border-[#E8E2D8] bg-[#F5EFE6] hover:bg-[#EFE9DF] text-[#1C1917] font-bold text-xs transition cursor-pointer"
              >
                이미 계정이 있으신가요? 로그인하기
              </button>
            </div>

            <div className="pt-2 border-t border-[#E8E2D8] flex items-center justify-center gap-4 text-xs text-[#78716C]">
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>카드 등록 없음</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>무료 회원가입</span>
              </span>
            </div>
          </div>
        </main>

        <footer className="p-6 text-center text-xs text-[#78716C]">
          © 2026 DeepAlgo. All rights reserved.
        </footer>

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          defaultMode={authMode}
          onSuccess={() => setIsAuthModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans selection:bg-emerald-500/20 selection:text-emerald-700 bg-[#FBF9F5] text-[#1C1917]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 w-full border-b border-[#E8E2D8] bg-[#FBF9F5]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Left Brand */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Link 
              href="/" 
              className="inline-flex items-center justify-center text-xs text-[#57534E] hover:text-[#1C1917] transition-colors bg-white border border-[#E8E2D8] p-1.5 sm:px-3 sm:py-1.5 rounded-lg shadow-xs shrink-0"
              title="메인으로 돌아가기"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline ml-1 font-medium">메인으로</span>
            </Link>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <img src="/deepalgo_logo.png" alt="DeepAlgo" className="w-6 h-6 rounded-lg object-contain shadow-sm shrink-0" />
              <span className="font-extrabold text-base sm:text-lg tracking-tight text-[#1C1917] shrink-0">
                DeepAlgo
              </span>
              <span className="hidden sm:inline-flex text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                Asset Portal
              </span>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Currency Mode Toggle Switch */}
            <div className="flex items-center bg-[#F5EFE6] p-0.5 rounded-lg border border-[#DFD7C7] text-xs font-semibold shrink-0">
              <button
                onClick={() => setCurrencyMode('KRW')}
                className={`px-2 sm:px-2.5 py-1 rounded-md transition-all whitespace-nowrap shrink-0 ${
                  currencyMode === 'KRW'
                    ? 'bg-emerald-600 text-white shadow-xs font-bold'
                    : 'text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                ₩ 원화
              </button>
              <button
                onClick={() => setCurrencyMode('USD')}
                className={`px-2 sm:px-2.5 py-1 rounded-md transition-all whitespace-nowrap shrink-0 ${
                  currencyMode === 'USD'
                    ? 'bg-emerald-600 text-white shadow-xs font-bold'
                    : 'text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                $ 달러
              </button>
            </div>

            {/* Live FX Badge */}
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-mono text-[#57534E] bg-white border border-[#E8E2D8] px-3 py-1.5 rounded-lg shadow-xs shrink-0">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
              <span>환율:</span>
              <span className="text-[#1C1917] font-semibold">₩{usdKrwRate.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
            </div>

            {/* Refresh Button */}
            <button
              onClick={fetchQuotes}
              disabled={isRefreshing}
              className="p-1.5 sm:p-2 rounded-lg bg-white border border-[#E8E2D8] text-[#57534E] hover:text-[#1C1917] transition-colors shadow-xs shrink-0"
              title="실시간 시세 새로고침"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-600' : ''}`} />
            </button>

            {/* Auth Buttons */}
            {user ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  title={user.email || ''}
                  className="hidden md:inline text-xs font-medium text-[#57534E] truncate max-w-[140px] cursor-default"
                >
                  {user.user_metadata?.full_name || user.user_metadata?.name || (user.email ? user.email.split('@')[0] : '회원')}
                </span>
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-1 text-xs text-[#57534E] hover:text-[#1C1917] bg-white border border-[#E8E2D8] p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg transition-colors shadow-xs shrink-0"
                  title="로그아웃"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">로그아웃</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="flex items-center gap-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors shadow-md shadow-emerald-600/20 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">로그인/동기화</span>
                <span className="sm:hidden">로그인</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {isSummaryLoading && (
          <div className="mb-5 p-3.5 rounded-2xl border border-emerald-200 bg-white shadow-xs relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-[#E8E2D8] overflow-hidden">
              <div className="h-full w-2/5 bg-emerald-500 rounded-full loading-sweep-bar" />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#1C1917]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
                <span>실시간 원/달러 환율 및 보유 종목 시세를 불러오는 중...</span>
              </div>
              <span className="text-[11px] font-mono text-emerald-700 font-semibold hidden sm:inline">
                SYNCING LIVE QUOTES
              </span>
            </div>
          </div>
        )}

        {/* Portfolio Summary Card Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
          {/* 1. Total Assets */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs relative overflow-hidden">
            <div className="text-xs font-medium text-[#78716C] mb-1 flex items-center justify-between">
              <span>내 총 평가자산</span>
              <span className="text-[10px] text-[#A8A29E] font-mono">실시간 시세</span>
            </div>
            {isSummaryLoading ? (
              <div className="space-y-2 py-2">
                <div className="h-8 w-40 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3.5 w-28 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className="text-2xl sm:text-3xl font-black text-[#1C1917] tracking-tight my-1 font-mono">
                  {currencyMode === 'KRW' ? (
                    <>₩{Math.round(calculations.totalCurrentKrw).toLocaleString()}</>
                  ) : (
                    <>${calculations.totalCurrentUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
                  )}
                </div>
                <div className="text-xs text-[#78716C] font-mono">
                  {currencyMode === 'KRW' ? (
                    <>≈ ${calculations.totalCurrentUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD</>
                  ) : (
                    <>≈ ₩{Math.round(calculations.totalCurrentKrw).toLocaleString()} 원</>
                  )}
                </div>
              </>
            )}
            <div className="absolute top-0 right-0 w-28 h-28 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />
          </div>

          {/* 2. Total PnL */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs relative overflow-hidden">
            <div className="text-xs font-medium text-[#78716C] mb-1 flex items-center justify-between">
              <span>총 평가손익</span>
              {isSummaryLoading ? (
                <span className="h-5 w-14 rounded-full bg-[#EFE9DF] animate-pulse" />
              ) : (
                <span className={`text-xs font-bold font-mono px-2 py-0.5 rounded-full ${
                  calculations.totalPnlUsd >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                }`}>
                  {calculations.totalPnlPct >= 0 ? '+' : ''}{calculations.totalPnlPct.toFixed(2)}%
                </span>
              )}
            </div>
            {isSummaryLoading ? (
              <div className="space-y-2 py-2">
                <div className="h-8 w-36 rounded-lg bg-[#EFE9DF] animate-pulse" />
                <div className="h-3.5 w-28 rounded bg-[#F5EFE6] animate-pulse" />
              </div>
            ) : (
              <>
                <div className={`text-2xl sm:text-3xl font-black tracking-tight my-1 font-mono ${
                  calculations.totalPnlUsd >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}>
                  {calculations.totalPnlUsd >= 0 ? '+' : ''}
                  {currencyMode === 'KRW' ? (
                    <>₩{Math.round(calculations.totalPnlKrw).toLocaleString()}</>
                  ) : (
                    <>${calculations.totalPnlUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
                  )}
                </div>
                <div className="text-xs text-[#78716C] font-mono">
                  {currencyMode === 'KRW' ? (
                    <>≈ {calculations.totalPnlUsd >= 0 ? '+' : ''}${calculations.totalPnlUsd.toFixed(2)} USD</>
                  ) : (
                    <>≈ {calculations.totalPnlKrw >= 0 ? '+' : ''}₩{Math.round(calculations.totalPnlKrw).toLocaleString()} 원</>
                  )}
                </div>
              </>
            )}
          </div>

          {/* 3. Action Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-[#78716C] mb-1">총 투자원금</div>
              {isSummaryLoading ? (
                <div className="h-7 w-32 rounded-lg bg-[#EFE9DF] animate-pulse my-1" />
              ) : (
                <div className="text-lg sm:text-xl font-bold text-[#1C1917] font-mono">
                  {currencyMode === 'KRW' ? (
                    <>₩{Math.round(calculations.totalInvestedKrw).toLocaleString()}</>
                  ) : (
                    <>${calculations.totalInvestedUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={openAddModal}
              className="w-full mt-3 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm py-2.5 px-4 rounded-xl transition-all shadow-md shadow-emerald-600/20 active:scale-[0.98] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>새 종목 추가하기</span>
            </button>
          </div>
        </div>

        {/* Market Health Thermometer */}
        <div className="mb-6">
          <MarketThermometer
            variant="compact"
            onLoaded={(mh: MarketHealthData) => setSpyHistory(mh.history || {})}
          />
        </div>

        {/* Cumulative Asset Curve */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-[#1C1917]">내 자산 누적 그래프</h3>
                {equityChart.hasSpyLine && equityChart.latestDiffPctPt !== null && (
                  <span
                    className={`text-[11px] font-bold font-mono px-2 py-0.5 rounded-full border ${
                      equityChart.latestDiffPctPt >= 0
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    SPY(S&amp;P500) 대비 {equityChart.latestDiffPctPt >= 0 ? '+' : ''}
                    {equityChart.latestDiffPctPt.toFixed(2)}%p
                  </span>
                )}
              </div>
              <p className="text-xs text-[#78716C] mt-0.5">
                {equitySnapshots.length <= 1
                  ? '주말(토·일)을 제외한 평일 기준으로 자동 기록됩니다 (1일차: 투자원금 대비 현재 평가)'
                  : `최근 ${equitySnapshots.length}일(주말 제외) 스냅샷 기준 (주식 평가자산)`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {equitySnapshots.length > 1 && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FBF9F5] border border-[#E8E2D8] text-[11px] font-semibold">
                  {(
                    [
                      { id: '1M', label: '1개월' },
                      { id: '3M', label: '3개월' },
                      { id: '6M', label: '6개월' },
                      { id: '1Y', label: '1년' },
                      { id: 'ALL', label: '전체' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setChartRange(r.id)}
                      className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                        chartRange === r.id ? 'bg-emerald-600 text-white' : 'text-[#78716C] hover:text-[#1C1917]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              )}
              {equitySnapshots.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDailyLog(!showDailyLog)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    showDailyLog
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-[#E8E2D8] bg-[#FBF9F5] text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <span>일자별 기록 ({equitySnapshots.length}일)</span>
                </button>
              )}
              {Object.keys(spyHistory).length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSpyBenchmark(!showSpyBenchmark)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    showSpyBenchmark
                      ? 'border-slate-300 bg-slate-50 text-slate-800'
                      : 'border-[#E8E2D8] bg-[#FBF9F5] text-[#78716C]'
                  }`}
                >
                  <span className="w-3 border-t-2 border-dashed border-slate-500 inline-block" />
                  <span>SPY 비교</span>
                </button>
              )}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FBF9F5] border border-[#E8E2D8] text-xs font-semibold">
                <button
                  onClick={() => setChartMetric('equity')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    chartMetric === 'equity' ? 'bg-emerald-600 text-white' : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  총 평가자산
                </button>
                <button
                  onClick={() => setChartMetric('pnl')}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    chartMetric === 'pnl' ? 'bg-emerald-600 text-white' : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  누적 손익
                </button>
              </div>
            </div>
          </div>

          {!equityChart.hasData ? (
            <div className="h-[150px] flex items-center justify-center text-xs text-[#78716C] bg-[#FBF9F5] rounded-xl border border-dashed border-[#E8E2D8]">
              보유 종목을 1개 이상 추가하면 오늘부터 자산 누적 그래프가 자동으로 그려집니다.
            </div>
          ) : (
            <div className="space-y-3">
              {/* 기간 수익률 · SPY 비교 · MDD 요약 KPI 바 */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">기간 내 계좌 수익률</div>
                  <div className={`text-base font-extrabold font-mono mt-0.5 ${(equityChart.userRangeRetPct ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {equityChart.userRangeRetPct !== null
                      ? `${equityChart.userRangeRetPct >= 0 ? '+' : ''}${equityChart.userRangeRetPct.toFixed(2)}%`
                      : '-'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">동일기간 SPY (S&amp;P500)</div>
                  <div className={`text-base font-extrabold font-mono mt-0.5 ${(equityChart.spyRangeRetPct ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {equityChart.spyRangeRetPct !== null
                      ? `${equityChart.spyRangeRetPct >= 0 ? '+' : ''}${equityChart.spyRangeRetPct.toFixed(2)}%`
                      : '-'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">최대 낙폭 (MDD)</div>
                  <div className="text-base font-extrabold font-mono mt-0.5 text-rose-600">
                    {equityChart.maxDrawdownPct.toFixed(2)}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">고점 대비 현재 낙폭</div>
                  <div className={`text-base font-extrabold font-mono mt-0.5 ${equityChart.currentDrawdownPct < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {equityChart.currentDrawdownPct.toFixed(2)}%
                  </div>
                </div>
              </div>
              <div className="flex items-start">
                {/* 고정 Y축 (가로 스크롤 시에도 금액 눈금 유지) */}
                <svg viewBox="0 0 78 190" className="w-[70px] sm:w-[78px] h-[190px] shrink-0 overflow-visible">
                  {equityChart.yTicks.map((tick, i) => (
                    <text
                      key={i}
                      x={70}
                      y={tick.y + 3.5}
                      textAnchor="end"
                      fill="#78716C"
                      fontSize="11"
                      fontFamily="monospace"
                    >
                      {tick.text}
                    </text>
                  ))}
                  <line
                    x1={77}
                    x2={77}
                    y1={equityChart.padTop}
                    y2={equityChart.plotBottom}
                    stroke="#D6CFC2"
                  />
                </svg>

                {/* 가로 스크롤 가능 플롯 영역 (날짜가 많아져도 모든 날짜 라벨 표시) */}
                <div ref={chartScrollRef} className="flex-1 overflow-x-auto pb-1">
                  <svg
                    viewBox={`0 0 ${equityChart.chartWidth} 190`}
                    style={{
                      width: equityChart.points.length > 11 ? `${equityChart.chartWidth}px` : '100%',
                      minWidth: equityChart.points.length > 11 ? `${equityChart.chartWidth}px` : undefined,
                    }}
                    className="h-[190px] block"
                  >
                    <defs>
                      <linearGradient id="deepalgoEquityFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {equityChart.yTicks.map((tick, i) => (
                      <line
                        key={i}
                        x1={0}
                        x2={equityChart.chartWidth}
                        y1={tick.y}
                        y2={tick.y}
                        stroke={i === equityChart.yTicks.length - 1 ? '#D6CFC2' : '#E8E2D8'}
                        strokeDasharray={i === equityChart.yTicks.length - 1 ? undefined : '3 3'}
                      />
                    ))}
                    <path d={equityChart.areaPath} fill="url(#deepalgoEquityFill)" />
                    {equityChart.hasSpyLine && equityChart.spyLinePath && (
                      <path
                        d={equityChart.spyLinePath}
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="2"
                        strokeDasharray="5 4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    <path d={equityChart.linePath} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    {hoveredChartIdx !== null && equityChart.coords[hoveredChartIdx] && (
                      <line
                        x1={equityChart.coords[hoveredChartIdx][0]}
                        x2={equityChart.coords[hoveredChartIdx][0]}
                        y1={equityChart.padTop}
                        y2={equityChart.plotBottom}
                        stroke="#059669"
                        strokeOpacity="0.35"
                        strokeDasharray="3 3"
                      />
                    )}
                    {equityChart.coords.map((pt, i) => {
                      const isActive = hoveredChartIdx === i;
                      const showDot = isActive || i === equityChart.coords.length - 1 || equityChart.coords.length <= 18;
                      return (
                        <g key={i}>
                          {showDot && (
                            <circle
                              cx={pt[0]}
                              cy={pt[1]}
                              r={isActive ? 6 : i === equityChart.coords.length - 1 ? 4.5 : 3}
                              fill={isActive ? '#047857' : '#059669'}
                              stroke="#FFFFFF"
                              strokeWidth="2"
                            />
                          )}
                          <circle
                            cx={pt[0]}
                            cy={pt[1]}
                            r={16}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredChartIdx(i)}
                            onMouseLeave={() => setHoveredChartIdx(null)}
                            onClick={() => setHoveredChartIdx(hoveredChartIdx === i ? null : i)}
                          />
                        </g>
                      );
                    })}
                    {hoveredChartIdx !== null &&
                      equityChart.coords[hoveredChartIdx] &&
                      equityChart.points[hoveredChartIdx] && (() => {
                        const [cx, cy] = equityChart.coords[hoveredChartIdx];
                        const pt = equityChart.points[hoveredChartIdx];
                        const sign = pt.value < 0 ? '-' : chartMetric === 'pnl' && pt.value > 0 ? '+' : '';
                        const valText =
                          currencyMode === 'KRW'
                            ? `${sign}₩${Math.round(Math.abs(pt.value)).toLocaleString()}`
                            : `${sign}$${Math.abs(pt.value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                        const boxW = equityChart.hasSpyLine && pt.spyValue !== null ? 168 : 136;
                        const boxH = equityChart.hasSpyLine && pt.spyValue !== null ? 56 : 40;
                        const boxX = Math.min(Math.max(cx - boxW / 2, 4), equityChart.chartWidth - boxW - 4);
                        const boxY = cy > 76 ? cy - boxH - 10 : cy + 12;
                        const spySign = (pt.spyValue ?? 0) < 0 ? '-' : chartMetric === 'pnl' && (pt.spyValue ?? 0) > 0 ? '+' : '';
                        const spyText =
                          pt.spyValue !== null
                            ? currencyMode === 'KRW'
                              ? `${spySign}₩${Math.round(Math.abs(pt.spyValue)).toLocaleString()}`
                              : `${spySign}$${Math.abs(pt.spyValue).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : '';
                        return (
                          <g pointerEvents="none">
                            <rect
                              x={boxX}
                              y={boxY}
                              width={boxW}
                              height={boxH}
                              rx={8}
                              fill="#1C1917"
                              fillOpacity="0.94"
                            />
                            <text
                              x={boxX + boxW / 2}
                              y={boxY + 15}
                              textAnchor="middle"
                              fill="#D6CFC2"
                              fontSize="10"
                              fontFamily="monospace"
                            >
                              {pt.label}
                            </text>
                            <text
                              x={boxX + boxW / 2}
                              y={boxY + 31}
                              textAnchor="middle"
                              fill="#34D399"
                              fontSize="11.5"
                              fontWeight="700"
                              fontFamily="monospace"
                            >
                              내 자산 {valText}
                            </text>
                            {equityChart.hasSpyLine && pt.spyValue !== null && (
                              <text
                                x={boxX + boxW / 2}
                                y={boxY + 47}
                                textAnchor="middle"
                                fill="#CBD5E1"
                                fontSize="10"
                                fontFamily="monospace"
                              >
                                SPY {spyText} ({(pt.spyRetPct ?? 0) >= 0 ? '+' : ''}{(pt.spyRetPct ?? 0).toFixed(1)}%)
                              </text>
                            )}
                          </g>
                        );
                      })()}
                    {/* X-axis tick labels (모든 날짜 누락 없이 표시) */}
                    {equityChart.xTicks.map((xt, idx) => (
                      <g key={idx}>
                        <line
                          x1={xt.x}
                          x2={xt.x}
                          y1={equityChart.plotBottom}
                          y2={equityChart.plotBottom + 4}
                          stroke="#A8A29E"
                        />
                        <text
                          x={xt.x}
                          y={equityChart.plotBottom + 18}
                          textAnchor={xt.anchor}
                          fill="#78716C"
                          fontSize="11"
                          fontFamily="monospace"
                        >
                          {xt.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>

              {showDailyLog && equitySnapshots.length > 0 && (
                <div className="pt-3 border-t border-[#E8E2D8] overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#FAF7F2] text-[#78716C] border-b border-[#E8E2D8]">
                      <tr>
                        <th className="py-2 px-3">날짜</th>
                        <th className="py-2 px-3 text-right">총 평가자산</th>
                        <th className="py-2 px-3 text-right">투자원금</th>
                        <th className="py-2 px-3 text-right">누적 손익</th>
                        <th className="py-2 px-3 text-right">수익률</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F5EFE6] font-mono">
                      {[...equitySnapshots].reverse().map((s) => {
                        const mul = currencyMode === 'KRW' ? (s.usd_krw_rate || usdKrwRate) : 1;
                        const isPos = s.pnl_usd >= 0;
                        return (
                          <tr key={s.snapshot_date} className="hover:bg-[#FAF7F2]">
                            <td className="py-2 px-3 font-semibold text-[#1C1917]">{s.snapshot_date}</td>
                            <td className="py-2 px-3 text-right font-bold text-[#1C1917]">
                              {currencyMode === 'KRW'
                                ? `₩${Math.round(s.total_equity_usd * mul).toLocaleString()}`
                                : `$${s.total_equity_usd.toFixed(2)}`}
                            </td>
                            <td className="py-2 px-3 text-right text-[#78716C]">
                              {currencyMode === 'KRW'
                                ? `₩${Math.round(s.invested_usd * mul).toLocaleString()}`
                                : `$${s.invested_usd.toFixed(2)}`}
                            </td>
                            <td className={`py-2 px-3 text-right font-semibold ${isPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {isPos ? '+' : '-'}
                              {currencyMode === 'KRW'
                                ? `₩${Math.round(Math.abs(s.pnl_usd) * mul).toLocaleString()}`
                                : `$${Math.abs(s.pnl_usd).toFixed(2)}`}
                            </td>
                            <td className={`py-2 px-3 text-right font-bold ${isPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                              {s.pnl_pct >= 0 ? '+' : ''}{s.pnl_pct.toFixed(2)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Portfolio Sector Concentration Card */}
        {sectorBreakdown.length > 0 && (
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs mb-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm sm:text-base font-bold text-[#1C1917]">보유 종목 섹터 집중도</h3>
              </div>
              {sectorBreakdown[0] && sectorBreakdown[0].pct >= 50 && calculations.rows.length >= 2 && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {sectorBreakdown[0].sector} 비중 {sectorBreakdown[0].pct.toFixed(1)}% (집중 구간)
                </span>
              )}
            </div>

            <div className="w-full h-3 rounded-full overflow-hidden flex bg-[#F5EFE6]">
              {sectorBreakdown.map((sec) => (
                <div
                  key={sec.sector}
                  style={{ width: `${sec.pct}%`, backgroundColor: sec.color }}
                  title={`${sec.sector}: ${sec.pct.toFixed(1)}%`}
                  className="h-full transition-all"
                />
              ))}
            </div>

            <div className="flex flex-wrap gap-2.5 text-xs">
              {sectorBreakdown.map((sec) => (
                <div
                  key={sec.sector}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: sec.color }}
                  />
                  <span className="font-semibold text-[#1C1917]">{sec.sector}</span>
                  <span className="font-mono font-bold text-[#57534E]">{sec.pct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Section Header */}
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base sm:text-lg font-bold text-[#1C1917] flex items-center gap-2">
            <span>보유 종목 실시간 장부</span>
            <span className="text-xs font-mono font-normal text-[#78716C]">({portfolio.length}종목)</span>
          </h3>
        </div>

        {/* 1. Mobile Cards View (< md) */}
        <div className="block md:hidden space-y-3 mb-8">
          {loading && calculations.rows.length === 0 ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={`dash-sk-m-${i}`} className="p-4 rounded-2xl bg-white border border-[#E8E2D8] space-y-3 animate-pulse">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#EFE9DF]" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-20 rounded bg-[#EFE9DF]" />
                    <div className="h-3 w-32 rounded bg-[#F5EFE6]" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F5EFE6]">
                  <div className="h-5 w-16 rounded bg-[#EFE9DF]" />
                  <div className="h-5 w-20 rounded bg-[#EFE9DF]" />
                  <div className="h-5 w-16 rounded bg-[#EFE9DF] ml-auto" />
                </div>
              </div>
            ))
          ) : calculations.rows.length === 0 ? (
            <div className="py-12 text-center text-[#78716C] text-xs bg-white rounded-2xl border border-[#E8E2D8]">
              등록된 종목이 없습니다. [+ 새 종목 추가하기]를 눌러 보유 주식을 등록해보세요!
            </div>
          ) : (
            calculations.rows.map((row) => {
              const isPositive = row.pnlUsd >= 0;
              const signalMatch = algoSignals[row.ticker.toUpperCase()];
              const risk = portfolioRisks[row.id];
              const currentVal = currencyMode === 'KRW' ? Math.round(row.currentUsd * usdKrwRate) : row.currentUsd;
              const pnlVal = currencyMode === 'KRW' ? Math.round(row.pnlUsd * usdKrwRate) : row.pnlUsd;

              return (
                <div 
                  key={row.id}
                  className="p-4 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs space-y-3 relative"
                >
                  {/* Top: Ticker & Delete button */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#F5EFE6] border border-[#DFD7C7] flex items-center justify-center font-bold text-sm text-[#1C1917]">
                        {row.ticker.slice(0, 2)}
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setChartModalStock({
                              ticker: row.ticker,
                              companyName: row.notes || formatStockLabel(row.ticker),
                              curPrice: row.curPrice,
                              entryPrice: row.buy_price,
                              stopLoss: risk?.stopLoss,
                              chandelierExit: risk?.chandelierExit,
                              chandelierArmed: risk?.chandelierArmed,
                              activationPrice: risk?.activationPrice,
                              profitFloorStop: risk?.profitFloorStop,
                              returnPct: row.pnlPct,
                              statusLabel: risk
                                ? risk.chandelierArmed
                                  ? '추적 활성화 (+8%)'
                                  : '보호·추적 대기'
                                : '내 보유 종목',
                            })
                          }
                          className="inline-flex items-center gap-1 font-bold text-[#1C1917] hover:text-emerald-700 transition text-base cursor-pointer"
                          title="실시간 차트 보기"
                        >
                          <span>{row.ticker}</span>
                          <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                        </button>
                        {(row.notes || formatStockLabel(row.ticker)) && (
                          <div className="text-[11px] text-[#78716C]">{row.notes || formatStockLabel(row.ticker)}</div>
                        )}
                        <div className="text-xs text-[#78716C] font-mono">
                          {row.shares.toLocaleString()}주 · 매수 ${row.buy_price.toFixed(2)}
                          {row.created_at && (
                            <span className="ml-1.5 text-[10px] text-[#A8A29E]">
                              ({formatIsoToKstDate(row.created_at)})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openSellModal(row)}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                        title="매도 · 청산 기록"
                      >
                        매도
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(row)}
                        className="p-1.5 text-[#78716C] hover:text-[#1C1917] transition-colors cursor-pointer"
                        title="수량 · 평단 수정"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteStock(row.id)}
                        className="p-1.5 text-[#A8A29E] hover:text-rose-600 transition-colors cursor-pointer"
                        title="삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Risk & Signal Match Badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {risk && (
                      <>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          손절(-2.5N) ${risk.stopLoss.toFixed(2)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            risk.chandelierArmed
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-stone-100 text-stone-700 border-stone-200'
                          }`}
                        >
                          {risk.chandelierArmed
                            ? `추적 활성화 (-4N $${risk.chandelierExit.toFixed(2)})`
                            : `+8% 대기 ($${risk.activationPrice.toFixed(2)})`}
                        </span>
                      </>
                    )}
                    {signalMatch && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <Sparkles className="w-3 h-3 text-emerald-600 animate-pulse" />
                        <span>공식 시그널</span>
                      </div>
                    )}
                  </div>

                  {/* Pricing Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E8E2D8] text-xs">
                    <div>
                      <div className="text-[10px] text-[#A8A29E] mb-0.5">현재가</div>
                      <div className="font-mono text-[#1C1917] font-semibold">${row.curPrice.toFixed(2)}</div>
                      <div className={`text-[10px] font-mono ${row.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {row.dayChangePct >= 0 ? '+' : ''}{row.dayChangePct.toFixed(1)}%
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10px] text-[#A8A29E] mb-0.5">평가금액</div>
                      <div className="font-mono text-[#1C1917] font-semibold text-xs sm:text-sm truncate">
                        {currencyMode === 'KRW' ? `₩${currentVal.toLocaleString()}` : `$${currentVal.toFixed(2)}`}
                      </div>
                    </div>

                    <div className="text-right min-w-0">
                      <div className="text-[10px] text-[#A8A29E] mb-0.5">평가손익</div>
                      <div className={`font-mono font-bold text-xs sm:text-sm truncate ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isPositive ? '+' : ''}{currencyMode === 'KRW' ? `₩${pnlVal.toLocaleString()}` : `$${pnlVal.toFixed(2)}`}
                      </div>
                      <div className={`text-[10px] font-semibold ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        ({isPositive ? '+' : ''}{row.pnlPct.toFixed(2)}%)
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 2. Desktop Table View (>= md) */}
        <div className="hidden md:block rounded-2xl border border-[#E8E2D8] bg-white shadow-xs overflow-hidden mb-8">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5EFE6] text-[#57534E] text-xs border-b border-[#E8E2D8] font-medium">
              <tr>
                <th className="py-4 px-5">종목 (Ticker)</th>
                <th className="py-4 px-5 text-right">보유 수량</th>
                <th className="py-4 px-5 text-right">매수 단가</th>
                <th className="py-4 px-5 text-right">실시간 현재가</th>
                <th className="py-4 px-5 text-right">평가 금액</th>
                <th className="py-4 px-5 text-right">평가 손익 (수익률)</th>
                <th className="py-4 px-5">리스크 추적 (-2.5N / +8%)</th>
                {calculations.rows.some((r) => Boolean(algoSignals[r.ticker.toUpperCase()])) && (
                  <th className="py-4 px-5 text-center">딥알고 시그널 매칭</th>
                )}
                <th className="py-4 px-5 text-center">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E2D8]">
              {loading && calculations.rows.length === 0 ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={`dash-sk-d-${i}`} className="animate-pulse">
                    <td className="py-4 px-5"><div className="h-4 w-28 rounded bg-[#EFE9DF]" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-12 rounded bg-[#F5EFE6] ml-auto" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-16 rounded bg-[#F5EFE6] ml-auto" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-16 rounded bg-[#EFE9DF] ml-auto" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-24 rounded bg-[#EFE9DF] ml-auto" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-20 rounded bg-[#EFE9DF] ml-auto" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-28 rounded bg-[#F5EFE6]" /></td>
                    <td className="py-4 px-5"><div className="h-4 w-6 rounded bg-[#F5EFE6] mx-auto" /></td>
                  </tr>
                ))
              ) : calculations.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F5EFE6] border border-[#DFD7C7] flex items-center justify-center text-emerald-700">
                        <Wallet className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-[#1C1917]">등록된 보유 종목이 없습니다</div>
                        <p className="text-xs text-[#78716C]">
                          내가 가진 미국 주식 티커와 매수 단가를 직접 입력해 보세요.
                        </p>
                      </div>
                      <button
                        onClick={openAddModal}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>내 보유 종목 직접 입력하기</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                calculations.rows.map((row) => {
                  const isPositive = row.pnlUsd >= 0;
                  const signalMatch = algoSignals[row.ticker.toUpperCase()];
                  const risk = portfolioRisks[row.id];
                  const currentVal = currencyMode === 'KRW' ? Math.round(row.currentUsd * usdKrwRate) : row.currentUsd;
                  const pnlVal = currencyMode === 'KRW' ? Math.round(row.pnlUsd * usdKrwRate) : row.pnlUsd;

                  return (
                    <tr key={row.id} className="hover:bg-[#FAF7F2] transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#F5EFE6] border border-[#DFD7C7] flex items-center justify-center font-bold text-xs text-[#1C1917]">
                            {row.ticker.slice(0, 2)}
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                setChartModalStock({
                                  ticker: row.ticker,
                                  companyName: row.notes || formatStockLabel(row.ticker),
                                  curPrice: row.curPrice,
                                  entryPrice: row.buy_price,
                                  stopLoss: risk?.stopLoss,
                                  chandelierExit: risk?.chandelierExit,
                                  chandelierArmed: risk?.chandelierArmed,
                                  activationPrice: risk?.activationPrice,
                                  profitFloorStop: risk?.profitFloorStop,
                                  returnPct: row.pnlPct,
                                  statusLabel: risk
                                    ? risk.chandelierArmed
                                      ? '추적 활성화 (+8%)'
                                      : '보호·추적 대기'
                                    : '내 보유 종목',
                                })
                              }
                              className="inline-flex items-center gap-1 font-bold text-[#1C1917] hover:text-emerald-700 transition cursor-pointer"
                              title="트레이딩뷰 차트 보기"
                            >
                              <span>{row.ticker}</span>
                              <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                            </button>
                            {(row.notes || formatStockLabel(row.ticker)) && (
                              <div className="text-[11px] text-[#78716C]">{row.notes || formatStockLabel(row.ticker)}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right font-mono text-[#57534E]">
                        {row.shares.toLocaleString()}주
                      </td>

                      <td className="py-4 px-5 text-right font-mono text-[#57534E]">
                        <div>${row.buy_price.toFixed(2)}</div>
                        {row.created_at && (
                          <div className="text-[10px] text-[#A8A29E]">{formatIsoToKstDate(row.created_at)}</div>
                        )}
                      </td>

                      <td className="py-4 px-5 text-right font-mono font-medium text-[#1C1917]">
                        ${row.curPrice.toFixed(2)}
                        <div className={`text-[10px] ${row.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {row.dayChangePct >= 0 ? '+' : ''}{row.dayChangePct.toFixed(2)}%
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right font-mono">
                        <div className="font-semibold text-[#1C1917]">
                          {currencyMode === 'KRW' ? `₩${currentVal.toLocaleString()}` : `$${currentVal.toFixed(2)}`}
                        </div>
                        <div className="text-[10px] text-[#A8A29E] font-mono">
                          {currencyMode === 'KRW' ? `$${row.currentUsd.toFixed(2)}` : `₩${Math.round(row.currentUsd * usdKrwRate).toLocaleString()}`}
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right font-mono">
                        <div className={`font-bold flex items-center justify-end gap-1 ${
                          isPositive ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {isPositive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                          <span>{isPositive ? '+' : ''}{currencyMode === 'KRW' ? `₩${pnlVal.toLocaleString()}` : `$${pnlVal.toFixed(2)}`}</span>
                        </div>
                        <div className={`text-[11px] font-semibold ${
                          isPositive ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          ({isPositive ? '+' : ''}{row.pnlPct.toFixed(2)}%)
                        </div>
                      </td>

                      <td className="py-4 px-5 text-xs">
                        {risk ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="text-rose-600 font-bold">손절 ${risk.stopLoss.toFixed(2)}</span>
                              <span className="text-[10px] text-[#78716C]">
                                ({risk.stopLossDistPct >= 0 ? `-${risk.stopLossDistPct.toFixed(1)}%` : '이탈'})
                              </span>
                            </div>
                            <div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  risk.chandelierArmed
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-stone-100 text-stone-700 border-stone-200'
                                }`}
                              >
                                {risk.chandelierArmed
                                  ? `추적 활성 · -4N $${risk.chandelierExit.toFixed(2)}`
                                  : `+8% 대기 ($${risk.activationPrice.toFixed(2)})`}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[#A8A29E] font-mono">계산 중...</span>
                        )}
                      </td>

                      {calculations.rows.some((r) => Boolean(algoSignals[r.ticker.toUpperCase()])) && (
                        <td className="py-4 px-5 text-center">
                          {signalMatch ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <Sparkles className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                              공식 시그널 목록에 포함된 종목
                            </span>
                          ) : (
                            <span className="text-xs text-[#A8A29E]">-</span>
                          )}
                        </td>
                      )}

                      <td className="py-4 px-5 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openSellModal(row)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                            title="매도 완료 처리 및 청산 일지 기록"
                          >
                            매도
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F5EFE6] transition-colors cursor-pointer"
                            title="수량 · 매수단가 · 메모 수정"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStock(row.id)}
                            className="p-1.5 rounded-lg text-[#A8A29E] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Personal Closed Trades Journal */}
        <section className="mb-8 p-5 sm:p-6 rounded-2xl bg-white border border-[#E8E2D8] shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#1C1917] flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-600" />
                <span>내 청산 매매 일지</span>
                <span className="text-xs font-mono font-normal text-[#78716C]">({closedTrades.length}건)</span>
              </h3>
              <p className="text-xs text-[#78716C] mt-0.5">
                보유 종목의 [매도] 버튼을 누르면 실현 손익·승률·손익비가 이 일지에 자동 누적됩니다.
              </p>
            </div>
            {closedTrades.length > 0 && (
              <button
                type="button"
                onClick={handleExportClosedCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DFD7C7] bg-[#FAF7F2] hover:bg-[#F5EFE6] text-xs font-bold text-[#1C1917] transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>CSV 내보내기</span>
              </button>
            )}
          </div>

          {closedTrades.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-[#DFD7C7] bg-[#FAF7F2] text-center text-xs text-[#78716C]">
              아직 기록된 매도·청산 내역이 없습니다. 보유 종목에서 <strong className="text-emerald-700">[매도]</strong>를 눌러 첫 실현 손익을 기록해 보세요.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">총 청산 / 승·패</div>
                  <div className="text-base font-extrabold font-mono text-[#1C1917] mt-0.5">
                    {closedSummary.count}건{' '}
                    <span className="text-xs font-semibold text-[#78716C]">
                      ({closedSummary.wins}승 · {closedSummary.losses}패)
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">개인 매매 승률</div>
                  <div className="text-base font-extrabold font-mono text-[#1C1917] mt-0.5">
                    {closedSummary.winRate.toFixed(1)}%
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">누적 실현 손익</div>
                  <div
                    className={`text-base font-extrabold font-mono mt-0.5 ${
                      closedSummary.totalRealizedUsd >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {closedSummary.totalRealizedUsd >= 0 ? '+' : '-'}
                    {currencyMode === 'KRW'
                      ? `₩${Math.round(Math.abs(closedSummary.totalRealizedUsd) * usdKrwRate).toLocaleString()}`
                      : `$${Math.abs(closedSummary.totalRealizedUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8]">
                  <div className="text-[11px] font-semibold text-[#78716C]">평균 손익비 · 수익률</div>
                  <div className="text-base font-extrabold font-mono text-[#1C1917] mt-0.5">
                    {closedSummary.payoff} : 1{' '}
                    <span
                      className={`text-xs font-bold ${
                        closedSummary.avgPct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      ({closedSummary.avgPct >= 0 ? '+' : ''}{closedSummary.avgPct.toFixed(2)}%)
                    </span>
                  </div>
                </div>
              </div>

              {/* Mobile Closed Cards */}
              <div className="block md:hidden space-y-2.5">
                {closedTrades.map((ct) => {
                  const isWin = ct.realized_pnl_usd >= 0;
                  const pnlDisplay =
                    currencyMode === 'KRW'
                      ? `₩${Math.round(Math.abs(ct.realized_pnl_usd) * usdKrwRate).toLocaleString()}`
                      : `$${Math.abs(ct.realized_pnl_usd).toFixed(2)}`;
                  return (
                    <div key={ct.id} className="p-3.5 rounded-xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm text-[#1C1917]">{ct.ticker}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                isWin
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {ct.reason}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#78716C] mt-0.5">
                            {ct.exit_date} · {ct.shares.toLocaleString()}주 · ${ct.buy_price.toFixed(2)} → ${ct.sell_price.toFixed(2)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteClosedTrade(ct.id)}
                          className="p-1 text-[#A8A29E] hover:text-rose-600 cursor-pointer"
                          title="기록 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-[#E8E2D8]">
                        <span className="text-[#78716C] truncate max-w-[55%]">{ct.notes || ct.company_name || '-'}</span>
                        <span className={`font-mono font-bold ${isWin ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isWin ? '+' : '-'}{pnlDisplay} ({ct.realized_pct >= 0 ? '+' : ''}{ct.realized_pct.toFixed(2)}%)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Closed Table */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E8E2D8]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F5EFE6] text-[#57534E] border-b border-[#E8E2D8]">
                    <tr>
                      <th className="py-3 px-4">청산일</th>
                      <th className="py-3 px-4">종목</th>
                      <th className="py-3 px-4 text-right">수량</th>
                      <th className="py-3 px-4 text-right">매수가 → 매도가</th>
                      <th className="py-3 px-4 text-right">실현 손익 (수익률)</th>
                      <th className="py-3 px-4 text-center">매도 사유</th>
                      <th className="py-3 px-4">메모</th>
                      <th className="py-3 px-4 text-center">삭제</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E2D8]">
                    {closedTrades.map((ct) => {
                      const isWin = ct.realized_pnl_usd >= 0;
                      const pnlDisplay =
                        currencyMode === 'KRW'
                          ? `₩${Math.round(Math.abs(ct.realized_pnl_usd) * usdKrwRate).toLocaleString()}`
                          : `$${Math.abs(ct.realized_pnl_usd).toFixed(2)}`;
                      return (
                        <tr key={ct.id} className="hover:bg-[#FAF7F2]">
                          <td className="py-3 px-4 font-mono text-[#57534E]">{ct.exit_date}</td>
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-[#1C1917]">{ct.ticker}</span>
                            {ct.company_name && (
                              <span className="ml-2 text-[#78716C]">{ct.company_name}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#57534E]">
                            {ct.shares.toLocaleString()}주
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#1C1917]">
                            ${ct.buy_price.toFixed(2)} → ${ct.sell_price.toFixed(2)}
                          </td>
                          <td className={`py-3 px-4 text-right font-mono font-bold ${isWin ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {isWin ? '+' : '-'}{pnlDisplay}{' '}
                            <span className="text-[11px]">({ct.realized_pct >= 0 ? '+' : ''}{ct.realized_pct.toFixed(2)}%)</span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                isWin
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {ct.reason}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[#78716C] max-w-[180px] truncate">{ct.notes || '-'}</td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteClosedTrade(ct.id)}
                              className="p-1 text-[#A8A29E] hover:text-rose-600 transition-colors cursor-pointer"
                              title="기록 삭제"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* Telegram Membership CTA (Conditional on isPaid) */}
        {isPaid ? (
          <div className="p-6 rounded-2xl bg-gradient-to-r from-emerald-50 via-white to-emerald-50 border border-emerald-200 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
            <div>
              <div className="text-emerald-950 font-bold text-sm mb-1 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>멤버십 정회원 인증 완료</span>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                  ACTIVE
                </span>
                {paidUntil && (
                  <span className="text-[10px] font-mono font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                    만료 D-{Math.max(0, Math.ceil((new Date(paidUntil).getTime() - Date.now()) / 86400000))} ({new Date(paidUntil).toLocaleDateString('ko-KR')})
                  </span>
                )}
              </div>
              <div className="text-[#57534E] text-xs md:text-sm">
                매일 아침 미국장 마감 직후 딥알고 시그널이 전용 텔레그램으로 실시간 전송됩니다.
              </div>
              {reissueMessage && (
                <div className="mt-1.5 text-xs font-semibold text-emerald-700">
                  {reissueMessage}
                </div>
              )}
            </div>
            <div className="shrink-0 flex flex-wrap items-center gap-2">
              {inviteLink && (
                <a
                  href={inviteLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-3 rounded-xl transition-all shadow-md shadow-emerald-600/20 active:scale-95 cursor-pointer"
                >
                  <span>전용 텔레그램 채널 입장하기</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={handleReissueInviteLink}
                disabled={reissuingInvite}
                className="flex items-center gap-1.5 px-4 py-3 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reissuingInvite ? 'animate-spin' : ''}`} />
                <span>{reissuingInvite ? '발급 중...' : '새 초대 링크 발급'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-gradient-to-r from-[#F5EFE6] via-white to-[#F5EFE6] border border-[#E8E2D8] flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
            <div>
              <div className="text-[#1C1917] font-bold text-sm mb-1 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-600" />
                <span>유료 멤버십 전용 텔레그램 시그널 채널</span>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  베타 멤버십 (30일 이용권)
                </span>
              </div>
              <div className="text-[#57534E] text-xs md:text-sm">
                매일 아침 미국장 마감 직후 확정된 딥알고 독자 시그널과 원칙 손절선을 실시간으로 수신하세요.
              </div>
            </div>
            <button
              onClick={() => setIsCheckoutOpen(true)}
              className="shrink-0 flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 font-extrabold text-xs px-5 py-3 rounded-xl transition-all shadow-md shadow-emerald-500/20 active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>멤버십 시작하기 (월 14,900원)</span>
            </button>
          </div>
        )}
      </main>

      {/* Add Stock Modal with Quick Chips */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#FBF9F5] border border-[#E8E2D8] rounded-2xl p-6 shadow-2xl relative text-[#1C1917]">
            <button
              onClick={() => setIsAddModalOpen(false)}
              className="absolute top-4 right-4 text-[#78716C] hover:text-[#1C1917]"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-[#1C1917] mb-1">내 보유 종목 추가</h3>
            <p className="text-xs text-[#78716C] mb-4">
              보유 중인 주식 티커와 매수 단가, 수량을 입력하세요.
            </p>

            {/* Quick Chips */}
            <div className="mb-4">
              <label className="block text-[11px] font-medium text-[#78716C] mb-1.5">주요 미국 주식 빠른 선택</label>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_CHIPS.map(c => (
                  <button
                    key={c.ticker}
                    type="button"
                    onClick={() => handleChipClick(c.ticker)}
                    className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                      newTicker === c.ticker
                        ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                        : 'bg-white text-[#57534E] border-[#E8E2D8] hover:bg-[#F5EFE6]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleAddStock} className="space-y-4">
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#44403C]">종목명 또는 티커 (Ticker)</label>
                  {livePreviewQuote && (
                    <span className="text-[11px] font-mono font-semibold text-emerald-700">
                      현재가 ${livePreviewQuote.curPrice.toFixed(2)}{' '}
                      <span className={livePreviewQuote.dayChangePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                        ({livePreviewQuote.dayChangePct >= 0 ? '+' : ''}{livePreviewQuote.dayChangePct.toFixed(2)}%)
                      </span>
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  placeholder="영문 티커 또는 한글명 입력 (NASDAQ · NYSE · ETF 전체 검색)"
                  value={newTicker}
                  onFocus={() => setShowTickerDropdown(newTicker.trim().length > 0)}
                  onBlur={() => setTimeout(() => setShowTickerDropdown(false), 160)}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[a-z]/g, (ch) => ch.toUpperCase());
                    setNewTicker(v);
                    setAddError('');
                    setShowTickerDropdown(v.trim().length > 0);
                  }}
                  onKeyDown={(e) => {
                    if (!showTickerDropdown || tickerSuggestions.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIdx((prev) => (prev + 1) % tickerSuggestions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIdx((prev) => (prev - 1 + tickerSuggestions.length) % tickerSuggestions.length);
                    } else if (e.key === 'Enter' && showTickerDropdown) {
                      const pick = tickerSuggestions[highlightedIdx];
                      if (pick) {
                        e.preventDefault();
                        selectTickerOption(pick);
                      }
                    } else if (e.key === 'Escape') {
                      setShowTickerDropdown(false);
                    }
                  }}
                  className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:border-emerald-600 transition"
                />

                {showTickerDropdown && newTicker.trim().length > 0 && (searchingTickers || tickerSuggestions.length > 0) && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-[#E8E2D8] rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-[#F5EFE6]">
                    {searchingTickers && tickerSuggestions.length === 0 ? (
                      <div className="px-3.5 py-2.5 text-xs text-[#78716C]">미국 종목 검색 중...</div>
                    ) : (
                      tickerSuggestions.map((opt, idx) => (
                        <button
                          key={opt.symbol}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectTickerOption(opt);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            idx === highlightedIdx ? 'bg-emerald-50' : 'hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-extrabold text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                {opt.symbol}
                              </span>
                              <span className="text-xs font-semibold text-[#1C1917] truncate">
                                {opt.koName ? `${opt.koName} · ${opt.name}` : opt.name}
                              </span>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-[#78716C] shrink-0">{opt.exchange}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">보유 수량 (주)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.000001"
                    required
                    placeholder="예: 10"
                    value={newShares}
                    onChange={(e) => {
                      setNewShares(e.target.value);
                      setAddError('');
                    }}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:border-emerald-600 font-mono transition"
                  />
                </div>
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-medium text-[#44403C]">매수 단가 ($)</label>
                    {fetchingPrice && <span className="text-[10px] text-emerald-700 animate-pulse">시세 조회 중...</span>}
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    placeholder="예: 125.50"
                    value={newBuyPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewBuyPrice(val);
                      setIsManualBuyPrice(val.trim().length > 0);
                      setAddError('');
                    }}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:border-emerald-600 font-mono transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#44403C]">매수일 (산 날짜)</label>
                  <span className="text-[10px] text-[#78716C]">과거 매수일 선택 시 +8%·-4N 추적에 반영</span>
                </div>
                <input
                  type="date"
                  required
                  max={getKstTodayStr()}
                  value={newBuyDate}
                  onChange={(e) => {
                    setNewBuyDate(e.target.value);
                    setAddError('');
                  }}
                  className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                />
              </div>

              {existingMatchingItem && (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">
                      이미 {existingMatchingItem.ticker} 보유 중 ({existingMatchingItem.shares.toLocaleString()}주 · 평단 ${existingMatchingItem.buy_price.toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#1C1917]">
                      <input
                        type="radio"
                        name="mergeMode"
                        checked={mergeExistingOnAdd}
                        onChange={() => setMergeExistingOnAdd(true)}
                        className="accent-emerald-600"
                      />
                      <span>평단가 자동 합산 (추매)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#57534E]">
                      <input
                        type="radio"
                        name="mergeMode"
                        checked={!mergeExistingOnAdd}
                        onChange={() => setMergeExistingOnAdd(false)}
                        className="accent-emerald-600"
                      />
                      <span>별도 행으로 추가</span>
                    </label>
                  </div>
                  {mergeExistingOnAdd && mergePreview && (
                    <div className="pt-1 border-t border-emerald-200 font-mono text-[11px] font-bold text-emerald-800">
                      합산 후 예상: {mergePreview.totalShares.toLocaleString()}주 · 새 평단가 ${mergePreview.avgPrice.toFixed(2)}
                    </div>
                  )}
                </div>
              )}

              {addError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">종목명 / 메모 (자동 입력 · 수정 가능)</label>
                <input
                  type="text"
                  placeholder="예: CrowdStrike (크라우드스트라이크)"
                  value={newNotes}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewNotes(val);
                    setIsManualNotes(val.trim().length > 0);
                  }}
                  className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:border-emerald-600 transition"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 bg-white hover:bg-[#F5EFE6] border border-[#E8E2D8] text-[#57534E] text-xs font-semibold py-2.5 rounded-xl transition-colors"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 rounded-xl transition-colors shadow-md shadow-emerald-600/20 active:scale-95"
                >
                  {saving ? '저장 중...' : mergeExistingOnAdd && existingMatchingItem ? '기존 보유와 합산하기' : '저장하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Holding Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#FBF9F5] border border-[#E8E2D8] rounded-2xl p-6 shadow-2xl relative text-[#1C1917]">
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="absolute top-4 right-4 text-[#78716C] hover:text-[#1C1917]"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-[#1C1917] mb-1">
              보유 종목 수정 · {editingItem.ticker}
            </h3>
            <p className="text-xs text-[#78716C] mb-4">
              수량, 매수 평단가 또는 종목 메모를 수정하면 손절선(-2.5N)과 자산 그래프가 즉시 재계산됩니다.
            </p>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">보유 수량 (주)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.000001"
                    required
                    value={editShares}
                    onChange={(e) => {
                      setEditShares(e.target.value);
                      setEditError('');
                    }}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">매수 단가 ($)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    value={editBuyPrice}
                    onChange={(e) => {
                      setEditBuyPrice(e.target.value);
                      setEditError('');
                    }}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#44403C]">매수일 (산 날짜)</label>
                  <span className="text-[10px] text-[#78716C]">실제 매수일로 변경 시 최고가 추적 재계산</span>
                </div>
                <input
                  type="date"
                  required
                  max={getKstTodayStr()}
                  value={editBuyDate}
                  onChange={(e) => {
                    setEditBuyDate(e.target.value);
                    setEditError('');
                  }}
                  className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#44403C] mb-1">종목명 / 메모</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm focus:outline-none focus:border-emerald-600 transition"
                />
              </div>

              {editError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 bg-white hover:bg-[#F5EFE6] border border-[#E8E2D8] text-[#57534E] text-xs font-semibold py-2.5 rounded-xl transition-colors"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 rounded-xl transition-colors shadow-md shadow-emerald-600/20"
                >
                  {editSaving ? '저장 중...' : '수정 완료'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sell / Close Position Modal */}
      {sellingItem && (() => {
        const sQty = parseFloat(sellShares);
        const sPx = parseFloat(sellPrice);
        const validPreview = Number.isFinite(sQty) && sQty > 0 && Number.isFinite(sPx) && sPx > 0;
        const previewPnlUsd = validPreview ? (sPx - sellingItem.buy_price) * sQty : 0;
        const previewPct =
          validPreview && sellingItem.buy_price > 0
            ? ((sPx - sellingItem.buy_price) / sellingItem.buy_price) * 100
            : 0;
        const previewPos = previewPnlUsd >= 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md bg-[#FBF9F5] border border-[#E8E2D8] rounded-2xl p-6 shadow-2xl relative text-[#1C1917]">
              <button
                type="button"
                onClick={() => setSellingItem(null)}
                className="absolute top-4 right-4 text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-lg font-bold text-[#1C1917] mb-1">
                매도 완료 · 청산 기록 ({sellingItem.ticker})
              </h3>
              <p className="text-xs text-[#78716C] mb-4 font-mono">
                보유 {sellingItem.shares.toLocaleString()}주 · 매수 평단 ${sellingItem.buy_price.toFixed(2)}
              </p>

              <form onSubmit={handleConfirmSell} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#44403C]">매도 수량 (주)</label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSellShares(String(Math.round((sellingItem.shares / 2) * 1_000_000) / 1_000_000))}
                        className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#E8E2D8] text-[#57534E] hover:bg-[#F5EFE6] cursor-pointer"
                      >
                        50% 분할
                      </button>
                      <button
                        type="button"
                        onClick={() => setSellShares(String(sellingItem.shares))}
                        className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                      >
                        전량
                      </button>
                    </div>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0.000001"
                    max={sellingItem.shares}
                    required
                    value={sellShares}
                    onChange={(e) => {
                      setSellShares(e.target.value);
                      setSellError('');
                    }}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">매도 단가 ($)</label>
                    <input
                      type="number"
                      step="any"
                      min="0.0001"
                      required
                      value={sellPrice}
                      onChange={(e) => {
                        setSellPrice(e.target.value);
                        setSellError('');
                      }}
                      className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">매도일</label>
                    <input
                      type="date"
                      required
                      value={sellDate}
                      onChange={(e) => setSellDate(e.target.value)}
                      className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] text-sm font-mono focus:outline-none focus:border-emerald-600 transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1.5">매도 사유</label>
                  <div className="flex flex-wrap gap-1.5">
                    {['익절 완료', '손절 기준 이탈', '분할 익절', '자율 매도'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setSellReason(r)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                          sellReason === r
                            ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                            : 'bg-white text-[#57534E] border-[#E8E2D8] hover:bg-[#F5EFE6]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">매도 복기 메모 (선택)</label>
                  <input
                    type="text"
                    placeholder="예: +8% 도달 후 샹들리에 익절 체결"
                    value={sellNotes}
                    onChange={(e) => setSellNotes(e.target.value)}
                    className="w-full bg-white border border-[#E8E2D8] rounded-xl px-3.5 py-2 text-[#1C1917] placeholder:text-[#A8A29E] text-sm focus:outline-none focus:border-emerald-600 transition"
                  />
                </div>

                {validPreview && (
                  <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E8E2D8] flex items-center justify-between text-xs">
                    <span className="text-[#57534E] font-medium">예상 실현 손익</span>
                    <span className={`font-mono font-extrabold ${previewPos ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {previewPos ? '+' : '-'}
                      {currencyMode === 'KRW'
                        ? `₩${Math.round(Math.abs(previewPnlUsd) * usdKrwRate).toLocaleString()}`
                        : `$${Math.abs(previewPnlUsd).toFixed(2)}`}{' '}
                      ({previewPct >= 0 ? '+' : ''}{previewPct.toFixed(2)}%)
                    </span>
                  </div>
                )}

                {sellError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{sellError}</span>
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSellingItem(null)}
                    className="flex-1 bg-white hover:bg-[#F5EFE6] border border-[#E8E2D8] text-[#57534E] text-xs font-semibold py-2.5 rounded-xl transition-colors"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={sellSaving}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2.5 rounded-xl transition-colors shadow-md shadow-emerald-600/20"
                  >
                    {sellSaving ? '처리 중...' : '매도 기록하기'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Auth / Login Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        defaultMode={authMode}
        onSuccess={() => setIsAuthModalOpen(false)}
      />

      {/* 14,900 Membership Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        user={user}
        onSuccess={() => setIsPaid(true)}
        onRequireAuth={() => {
          setIsCheckoutOpen(false);
          setAuthMode('login');
          setIsAuthModalOpen(true);
        }}
      />

      {/* Interactive TradingView Chart Modal */}
      <TradingViewModal stock={chartModalStock} onClose={() => setChartModalStock(null)} />
    </div>
  );
}
