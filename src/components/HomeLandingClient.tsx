'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  Sparkles,
  AlertCircle,
  BarChart3,
  Flame,
  Radio,
  Target,
  Zap,
  Lock,
  Wallet,
  DollarSign,
  ArrowUpRight,
  ShieldAlert,
  PlayCircle,
  Bell,
  Check,
  Award,
  Layers,
  ArrowDownRight,
  User as UserIcon,
  LogOut,
  Send,
  CreditCard,
  Search
} from 'lucide-react';
import SignalTrackRecord from '@/components/SignalTrackRecord';
import MarketThermometer, { MarketHealthData } from '@/components/MarketThermometer';
import StockResearchPanel from '@/components/StockResearchPanel';
import AuthModal from '@/components/AuthModal';
import CheckoutModal from '@/components/CheckoutModal';
import { createClient } from '@/lib/supabase/client';

interface DemoCandle {
  day: string;
  open: number;
  high: number;
  low: number;
  close: number;
  isEntry?: boolean;
  isExit?: boolean;
  isStop?: boolean;
}

type PageTab = 'overview' | 'track' | 'research' | 'simulation' | 'pricing';

const NAV_TABS: { id: PageTab; label: string; icon: any }[] = [
  { id: 'overview', label: '서비스 개요', icon: Layers },
  { id: 'track', label: '포착 성과 기록', icon: Sparkles },
  { id: 'research', label: '종목 리서치', icon: Search },
  { id: 'simulation', label: '차트 시뮬레이션', icon: BarChart3 },
  { id: 'pricing', label: '멤버십 · FAQ', icon: CreditCard },
];

export interface ClosedStatsSummary {
  count: number;
  winRate: string;
  payoff: string;
  period: string;
}

export default function HomeLandingClient({
  initialClosedStats = null,
  initialMarketHealth = null,
}: {
  initialClosedStats?: ClosedStatsSummary | null;
  initialMarketHealth?: MarketHealthData | null;
}) {
  const [activeTab, setActiveTab] = useState<PageTab>('overview');
  const [activeScenario, setActiveScenario] = useState<'homerun' | 'stoploss'>('homerun');
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signup' | 'login'>('signup');
  const [user, setUser] = useState<any>(null);
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [closedStats, setClosedStats] = useState<ClosedStatsSummary>(
    initialClosedStats || {
      count: 0,
      winRate: '-',
      payoff: '-',
      period: '청산 완료 기록 기준',
    }
  );

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const switchTab = (tab: PageTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'overview') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tab);
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param === 'overview' ||
      param === 'track' ||
      param === 'research' ||
      param === 'simulation' ||
      param === 'pricing'
    ) {
      setActiveTab(param);
    }
  }, []);

  const supabase = createClient();

  useEffect(() => {
    async function loadAuth() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        setUser(session?.user ?? null);
      } catch (e) {
        console.warn('Auth check error:', e);
      }
    }
    loadAuth();

    async function loadClosedSummary() {
      try {
        const { data: rawData } = await supabase
          .from('algo_signals')
          .select('entry_date, return_pct, signal_type')
          .eq('status', 'closed');
        const data = Array.isArray(rawData)
          ? rawData.filter((r: any) => !String(r?.signal_type || '').includes('과매도'))
          : [];
        if (data.length > 0) {
          const rets = data.map((r: any) => Number(r.return_pct)).filter((n: number) => Number.isFinite(n));
          const wins = rets.filter((n: number) => n > 0);
          const losses = rets.filter((n: number) => n < 0);
          const avgW = wins.length > 0 ? wins.reduce((a: number, b: number) => a + b, 0) / wins.length : 0;
          const avgL = losses.length > 0 ? Math.abs(losses.reduce((a: number, b: number) => a + b, 0) / losses.length) : 0;
          const dates = data.map((r: any) => r.entry_date).filter(Boolean).sort();
          const period = dates.length >= 2 ? `${dates[0].slice(0, 7)}~${dates[dates.length - 1].slice(0, 7)} (${rets.length}건)` : `청산 ${rets.length}건`;
          setClosedStats({
            count: rets.length,
            winRate: rets.length > 0 ? `${((wins.length / rets.length) * 100).toFixed(1)}%` : '-',
            payoff: avgL > 0 ? `${(avgW / avgL).toFixed(2)} : 1` : '-',
            period,
          });
        }
      } catch {
        // ignore
      }
    }
    loadClosedSummary();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function checkMembership() {
      if (user) {
        // 1. Admin email is automatically paid
        if (user.email === (process.env.ADMIN_EMAIL || '')) {
          setIsPaid(true);
          return;
        }
        // 2. Check Supabase profiles table
        try {
          const { data } = await supabase
            .from('profiles')
            .select('tier')
            .eq('id', user.id)
            .single();

          if (data && (data.tier === 'paid' || data.tier === 'vip' || data.tier === 'member')) {
            setIsPaid(true);
          } else {
            setIsPaid(false);
          }
        } catch {
          setIsPaid(false);
        }
      } else {
        setIsPaid(false);
      }
    }
    checkMembership();
  }, [user]);

  const openAuth = (mode: 'signup' | 'login') => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setIsPaid(false);
  };

  // 시뮬레이션용 가상 캔들 데이터
  const homerunCandles: DemoCandle[] = [
    { day: 'D-2', open: 145, high: 148, low: 144, close: 146 },
    { day: 'D-1', open: 146, high: 151, low: 145, close: 149 },
    { day: '진입일', open: 150, high: 158, low: 149, close: 156, isEntry: true },
    { day: 'D+3', open: 156, high: 164, low: 154, close: 162 },
    { day: 'D+7', open: 162, high: 175, low: 160, close: 172 },
    { day: 'D+14', open: 172, high: 188, low: 170, close: 185 },
    { day: 'D+21', open: 185, high: 202, low: 182, close: 198 },
    { day: 'D+28', open: 198, high: 215, low: 195, close: 212 },
    { day: '익절일', open: 212, high: 216, low: 203, close: 205, isExit: true },
  ];

  const stoplossCandles: DemoCandle[] = [
    { day: 'D-2', open: 152, high: 155, low: 150, close: 154 },
    { day: 'D-1', open: 153, high: 156, low: 151, close: 153 },
    { day: '진입일', open: 154, high: 157, low: 153, close: 156, isEntry: true },
    { day: 'D+1', open: 155, high: 156, low: 151, close: 152 },
    { day: '손절일', open: 151, high: 152, low: 147, close: 149, isStop: true },
    { day: 'D+4', open: 148, high: 149, low: 141, close: 142 },
    { day: 'D+7', open: 140, high: 142, low: 133, close: 135 },
    { day: 'D+14', open: 132, high: 134, low: 119, close: 121 },
    { day: 'D+21', open: 120, high: 122, low: 106, close: 108 },
  ];

  const currentCandles = activeScenario === 'homerun' ? homerunCandles : stoplossCandles;

  const faqs = [
    {
      q: '딥알고(DeepAlgo) 시그널은 어떤 종목을 분석하나요?',
      a: '미국 나스닥 및 S&P 500 대형주 중 딥알고 자체 퀀트 모멘텀·수급 필터를 통과한 주도주만을 선별합니다. 변동 위험이 크고 유동성이 낮은 소형주나 동전주(Penny Stocks)는 분석 대상에서 제외합니다.',
    },
    {
      q: '알림은 언제, 어디로 발송되나요?',
      a: '미국 정규장 마감 직후인 매일 한국시간 오전 06시 10분, 딥알고 공식 텔레그램 채널을 통해 발송됩니다. 아침에 요약 리포트를 확인하고 종목별 기준 가격을 파악할 수 있습니다.',
    },
    {
      q: '시그널 리포트에는 어떤 정보가 포함되나요?',
      a: '모호한 표현 대신 [종목 티커, 기준 진입가, 손절 기준선, 추적 기준선]을 소수점 둘째 자리 수치로 명확하게 정리해 제공합니다.',
    },
    {
      q: '월 14,900원 멤버십은 어떤 조건인가요?',
      a: '베타 기간 동안 월 14,900원(30일 이용권)으로 제공되며, 구독을 유지하는 동안 동일 요금이 적용됩니다.',
    },
    {
      q: '손익비 3.4 : 1은 어떤 의미인가요?',
      a: '손실이 발생하는 구간의 평균 손실 폭은 작게 제한하고, 추세가 이어지는 구간에서는 수익을 길게 가져가 손실 대비 수익 비율을 높이는 구조입니다. 딥알고는 정해진 손절 기준선과 추적 익절 기준선을 함께 산출해 손익 비대칭성을 수치로 관리합니다.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] selection:bg-emerald-500/20 selection:text-emerald-700 relative font-sans flex flex-col">
      {/* ================================================================
          1. STICKY HEADER & TURTLE-STYLE TAB BAR (Warm Ivory + Emerald)
         ================================================================ */}
      <header className="sticky top-0 z-40 border-b border-[#E8E2D8] bg-[#FBF9F5]/95 backdrop-blur-xl shadow-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          {/* Left: Logo */}
          <button
            type="button"
            onClick={() => switchTab('overview')}
            className="flex items-center gap-2.5 group cursor-pointer shrink-0"
          >
            <img
              src="/deepalgo_logo.png"
              alt="DeepAlgo Logo"
              className="w-8 h-8 rounded-xl object-contain shadow-md shadow-emerald-500/20 group-hover:scale-105 transition-transform"
            />
            <div className="flex items-baseline gap-1.5">
              <span className="font-black text-lg sm:text-xl tracking-tight text-[#1C1917] group-hover:text-emerald-700 transition-colors">
                딥알고
              </span>
              <span className="hidden sm:inline text-[11px] font-bold tracking-wider font-mono uppercase text-[#78716C]">
                DeepAlgo
              </span>
            </div>
          </button>

          {/* Center Tabs (Desktop inline) */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-xl border border-[#E8E2D8] bg-white shadow-xs">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id as any)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              <span>내 자산 포털</span>
            </Link>

            {user ? (
              <>
                <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E8E2D8] bg-white text-[#1C1917] text-xs font-mono shadow-xs">
                  <UserIcon className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="max-w-[100px] truncate">{user.user_metadata?.full_name || user.email?.split('@')[0]}</span>
                  {isPaid && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      정회원
                    </span>
                  )}
                </div>
                <button
                  onClick={handleLogout}
                  className="p-2 rounded-xl border border-[#E8E2D8] bg-white text-[#78716C] hover:text-[#1C1917] hover:bg-[#F5EFE6] transition text-xs cursor-pointer"
                  title="로그아웃"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openAuth('login')}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#E8E2D8] bg-white text-[#1C1917] hover:bg-[#F5EFE6] transition cursor-pointer shadow-xs whitespace-nowrap"
                >
                  로그인
                </button>
                <button
                  onClick={() => setShowCheckoutModal(true)}
                  className="hidden sm:flex px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-sm cursor-pointer items-center gap-1 whitespace-nowrap"
                >
                  <span>멤버십</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mobile Scrollable Tab Bar */}
        <div className="md:hidden border-t border-[#E8E2D8] bg-[#FAF7F2] px-3 py-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white text-[#57534E] border border-[#E8E2D8]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1">
      {/* ================================================================
          TAB 1: OVERVIEW (Hero + 4 Bento Stat Cards + Terminal Preview)
         ================================================================ */}
      {activeTab === 'overview' && (
      <>
      <section className="relative pt-10 sm:pt-14 pb-10 px-4 max-w-5xl mx-auto text-center space-y-6 overflow-hidden">
        {/* Top Pill Badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <Sparkles className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
          <span>S&amp;P 500 미국 주식 분석</span>
        </div>

        {/* Big Bold Headline */}
        <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.25] sm:leading-[1.2] text-[#1C1917] break-keep">
          미국 주식 추세 분석 <br />
          <span className="bg-gradient-to-r from-emerald-600 via-teal-600 to-amber-600 bg-clip-text text-transparent">
            딥알고 (DeepAlgo)
          </span>
        </h1>

        {/* Clean Subheadline */}
        <p className="text-sm sm:text-base font-medium leading-relaxed max-w-2xl mx-auto text-[#57534E] break-keep">
          S&amp;P 500 전 종목의 가격·거래량 데이터를 매일 자동으로 스캔합니다.<br className="hidden sm:inline" />
          <strong className="text-[#1C1917] font-bold">정해진 규칙에 따라 추출된 리서치 시그널과 기준선</strong>을 매일 아침 텔레그램으로 받아보세요.
        </p>

        {/* Hero CTA Buttons */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 active:scale-95 whitespace-nowrap"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>내 자산 실시간 계산기 시작하기</span>
          </Link>
          <button
            type="button"
            onClick={() => switchTab('track')}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl text-sm font-semibold border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-[#1C1917] shadow-xs transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <span>포착 시그널 성과 검증</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => setShowCheckoutModal(true)}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl text-sm font-semibold border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-[#57534E] shadow-xs transition text-center cursor-pointer whitespace-nowrap"
          >
            멤버십 신청하기
          </button>
        </div>

        {/* 4 Stat Cards in Bento Style */}
        <div className="pt-6 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 max-w-4xl mx-auto text-center">
          <button
            type="button"
            onClick={() => switchTab('track')}
            className="p-3.5 sm:p-6 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs hover:border-emerald-400 transition-all cursor-pointer text-center"
          >
            <div className="text-xl sm:text-3xl font-black text-emerald-600 tracking-tight font-mono">
              {closedStats.payoff}
            </div>
            <div className="text-[11px] sm:text-xs font-bold mt-1 text-[#1C1917] whitespace-nowrap">청산 기준 손익비</div>
            <p className="text-[10px] sm:text-[11px] font-medium mt-0.5 text-[#78716C]">{closedStats.period}</p>
          </button>

          <button
            type="button"
            onClick={() => switchTab('track')}
            className="p-3.5 sm:p-6 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs hover:border-teal-400 transition-all cursor-pointer text-center"
          >
            <div className="text-xl sm:text-3xl font-black text-teal-600 tracking-tight font-mono">
              {closedStats.winRate}
            </div>
            <div className="text-[11px] sm:text-xs font-bold mt-1 text-[#1C1917] whitespace-nowrap">청산 수익 비율</div>
            <p className="text-[10px] sm:text-[11px] font-medium mt-0.5 text-[#78716C]">{closedStats.period}</p>
          </button>

          <button
            type="button"
            onClick={() => switchTab('simulation')}
            className="p-3.5 sm:p-6 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs hover:border-amber-400 transition-all cursor-pointer text-center"
          >
            <div className="text-xl sm:text-3xl font-black text-amber-600 tracking-tight font-mono">
              S&amp;P 500
            </div>
            <div className="text-[11px] sm:text-xs font-bold mt-1 text-[#1C1917] whitespace-nowrap">미국 대형주 유니버스</div>
            <p className="text-[10px] sm:text-[11px] font-medium mt-0.5 text-[#78716C]">매일 정규장 마감 후 자동 집계</p>
          </button>

          <button
            type="button"
            onClick={() => switchTab('pricing')}
            className="p-3.5 sm:p-6 rounded-2xl border border-[#E8E2D8] bg-white shadow-xs hover:border-emerald-400 transition-all cursor-pointer text-center"
          >
            <div className="text-xl sm:text-3xl font-black tracking-tight font-mono text-emerald-600">
              14,900원
            </div>
            <div className="text-[11px] sm:text-xs font-bold mt-1 text-[#1C1917] whitespace-nowrap">공식 멤버십 요금</div>
            <p className="text-[10px] sm:text-[11px] font-medium mt-0.5 text-[#78716C]">초기 베타 요금 고정</p>
          </button>
        </div>
      </section>

      {/* ================================================================
          3. PRODUCT SHOWCASE (Clean Browser Frame)
         ================================================================ */}
      <section id="proof" className="pb-14 pt-2 px-4 max-w-5xl mx-auto">
        <div className="relative rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-10 shadow-md transition-all">
          {/* Top Browser Bar */}
          <div className="flex items-center justify-between pb-6 border-b border-[#E8E2D8]">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-rose-400" />
              <span className="w-3 h-3 rounded-full bg-amber-400" />
              <span className="w-3 h-3 rounded-full bg-emerald-400" />
              <span className="ml-2 text-xs font-mono text-[#78716C]">deepalgo.io/terminal</span>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              LIVE S&P 500 BOT RUNNING
            </span>
          </div>

          {/* Inner Grid Preview */}
          <div className="pt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            {/* Left: Real Telegram Notification Preview */}
            <div className="md:col-span-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                매일 아침 06:10 발송되는 실물 알림
              </div>
              <div className="p-5 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-3 text-xs shadow-inner text-[#1C1917]">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold flex items-center gap-1.5 text-[#1C1917]">
                    <Bell className="w-3.5 h-3.5 text-emerald-600" />
                    [신규 진입 포착 시그널]
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#E8E2D8] bg-white text-[#57534E]">
                    S&P 500
                  </span>
                </div>
                <div className="space-y-1.5 font-mono text-[#44403C]">
                  <div className="flex justify-between">
                    <span className="text-[#A8A29E]">종목:</span>
                    <strong className="text-[#1C1917]">LLY (일라이릴리)</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#A8A29E]">진입 매수가:</span>
                    <strong className="text-emerald-700 font-bold">$156.00</strong>
                  </div>
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span className="text-[#A8A29E]">원칙 손절선:</span>
                    <span>$149.00 (-1.2%)</span>
                  </div>
                  <div className="flex justify-between text-teal-700 font-bold">
                    <span className="text-[#A8A29E]">익절 관리:</span>
                    <span>최고점 추적 자동 상향</span>
                  </div>
                </div>
              </div>

              {/* Defense Badge */}
              <div className="p-3 sm:p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-amber-900">
                <span>손절 기준선 이탈 시 리스크 제한</span>
                <span className="font-mono text-[11px] sm:text-xs text-[#78716C]">-1.1% 기준선 이탈 시 -33% 하락 방어 사례</span>
              </div>
            </div>

            {/* Right: Key Philosophy Highlights */}
            <div className="md:col-span-7 space-y-4 md:pl-4">
              <h3 className="text-xl sm:text-2xl font-black tracking-tight text-[#1C1917] break-keep">
                "매일 아침 1회, 정량 데이터 리포트로 확인하세요"
              </h3>
              <p className="text-xs sm:text-sm leading-relaxed font-medium text-[#57534E] break-keep">
                미국 정규장은 한국 시간 밤 11시 30분부터 새벽 6시까지 열립니다.
                매일 오전 06시 10분 장 마감 직후 산출된 종목 데이터와 기준 가격을 텔레그램 리포트로 받아볼 수 있습니다.
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-1">
                  <div className="font-bold text-[#1C1917]">3단 명확한 가격</div>
                  <div className="text-[11px] text-[#78716C]">진입가 · 손절가 · 익절가 확정 통보</div>
                </div>
                <div className="p-4 rounded-2xl border border-[#E8E2D8] bg-[#FAF7F2] space-y-1">
                  <div className="font-bold text-[#1C1917]">S&P 500 필터링</div>
                  <div className="text-[11px] text-[#78716C]">미국 주요 대형주 대상 데이터 산출</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      </>
      )}

      {/* ================================================================
          TAB 2: OFFICIAL SIGNAL TRACK RECORD
         ================================================================ */}
      {activeTab === 'track' && (
      <section id="track-record" className="bg-[#FAF7F2] transition-colors">
        <div className="max-w-6xl mx-auto px-4 pt-6 sm:pt-8">
          <MarketThermometer variant="banner" initialData={initialMarketHealth} />
        </div>
        <SignalTrackRecord
          isPaid={isPaid}
          user={user}
          onOpenCheckout={() => setShowCheckoutModal(true)}
        />
      </section>
      )}

      {/* ================================================================
          TAB 2.5: QUANTITATIVE STOCK RESEARCH SEARCH
         ================================================================ */}
      {activeTab === 'research' && (
      <section id="stock-research" className="bg-[#FBF9F5] transition-colors">
        <StockResearchPanel />
      </section>
      )}

      {/* ================================================================
          TAB 3: INTERACTIVE CANDLE SIMULATION
         ================================================================ */}
      {activeTab === 'simulation' && (
      <section id="chart" className="py-10 sm:py-14 px-4 max-w-4xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-800">
            <Target className="w-3.5 h-3.5 text-emerald-600" />
            과거 데이터 시뮬레이션 (가상 성과)
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C1917] break-keep">
            손절 기준선과 추적 익절 기준선 시뮬레이션
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#57534E] break-keep">
            과거 데이터로 계산한 시뮬레이션이며 실제 수익이 아닙니다. 수수료·세금·슬리피지 미반영.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-3 w-full max-w-md mx-auto">
            <button
              onClick={() => setActiveScenario('homerun')}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                activeScenario === 'homerun'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-white text-[#57534E] border border-[#E8E2D8] hover:bg-[#FAF7F2]'
              }`}
            >
              케이스 ① 상승 추세 추적 (+38.4% 기준선 도달)
            </button>
            <button
              onClick={() => setActiveScenario('stoploss')}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                activeScenario === 'stoploss'
                  ? 'bg-rose-600 text-white shadow-md'
                  : 'bg-white text-[#57534E] border border-[#E8E2D8] hover:bg-[#FAF7F2]'
              }`}
            >
              케이스 ② 기준선 이탈 방어 (-1.2% 리스크 제한)
            </button>
          </div>
        </div>

        {/* Chart Card */}
        <div className="p-6 sm:p-8 rounded-3xl border border-[#E8E2D8] bg-white shadow-md space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E8E2D8] gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-lg text-[#1C1917]">
                  {activeScenario === 'homerun' ? 'LLY (일라이릴리 - 추세 상승)' : 'XYZ (가짜 돌파 트랩)'}
                </span>
                <span
                  className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                    activeScenario === 'homerun'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {activeScenario === 'homerun' ? '추적 기준선 도달' : '손절 기준선 도달'}
                </span>
              </div>
              <p className="text-xs mt-1 font-medium text-[#78716C]">
                {activeScenario === 'homerun'
                  ? '주가가 오를 때마다 익절 기준선이 따라 올라가 최고점에서 수익을 락인(Lock-in)합니다.'
                  : '진입가 대비 1.2% 하락 구간에서 손절 기준선이 작동한 시뮬레이션 사례입니다.'}
              </p>
            </div>

            <div className="text-left sm:text-right font-mono">
              <div
                className={`text-2xl font-black ${
                  activeScenario === 'homerun' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {activeScenario === 'homerun' ? '$205.00 (+38.4%)' : '$149.00 (-1.2%)'}
              </div>
              <div className="text-[11px] font-medium text-[#78716C]">
                {activeScenario === 'homerun' ? '최고점 익절 실현' : '손실 극소화 방어'}
              </div>
            </div>
          </div>

          {/* SVG Candles */}
          <div className="relative h-60 w-full flex items-end justify-between px-2 sm:px-6">
            {activeScenario === 'homerun' ? (
              <>
                <div className="absolute top-[22%] left-0 right-0 border-b border-dashed border-emerald-500 z-10 flex items-center px-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    최종 익절 기준선: $203.00 (+37%)
                  </span>
                </div>
                <div className="absolute bottom-[32%] left-0 right-0 border-b border-dashed border-[#A8A29E] z-10 flex items-center px-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E8E2D8] text-[#1C1917]">
                    기준 진입가: $156.00
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="absolute top-[48%] left-0 right-0 border-b border-dashed border-rose-500 z-10 flex items-center px-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                    원칙 손절 기준선: $149.00 (-1.2% 제한)
                  </span>
                </div>
                <div className="absolute bottom-[5%] right-2 z-10">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E8E2D8] text-[#78716C]">
                    기준선 이탈 후 추가 하락: $108 (-33%)
                  </span>
                </div>
              </>
            )}

            {currentCandles.map((c, idx) => {
              const isGreen = c.close >= c.open;
              const candleColor = isGreen ? '#10B981' : '#F43F5E';
              const minPrice = activeScenario === 'homerun' ? 140 : 100;
              const maxPrice = activeScenario === 'homerun' ? 220 : 170;
              const range = maxPrice - minPrice;

              const bottomPercent = ((Math.min(c.open, c.close) - minPrice) / range) * 100;
              const heightPercent = (Math.max(Math.abs(c.close - c.open), 1.5) / range) * 100;
              const wickBottom = ((c.low - minPrice) / range) * 100;
              const wickHeight = ((c.high - c.low) / range) * 100;

              return (
                <div key={idx} className="flex-1 flex flex-col items-center relative h-full justify-end">
                  <div
                    className="absolute w-[2px] opacity-75"
                    style={{
                      bottom: `${wickBottom}%`,
                      height: `${wickHeight}%`,
                      backgroundColor: candleColor,
                    }}
                  />
                  <div
                    className="absolute w-3.5 sm:w-6 rounded-xs transition-all duration-300"
                    style={{
                      bottom: `${bottomPercent}%`,
                      height: `${heightPercent}%`,
                      backgroundColor: candleColor,
                    }}
                  />
                  <span className="text-[9px] sm:text-[10px] mt-2 font-bold font-mono text-[#A8A29E]">
                    {c.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      )}

      {/* ================================================================
          TAB 4: EARLY BIRD PRICING & FAQ
         ================================================================ */}
      {activeTab === 'pricing' && (
      <>
      <section id="pricing" className="pt-10 sm:pt-14 pb-10 px-4 max-w-xl mx-auto space-y-7">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
            베타 멤버십 (30일 이용권)
          </div>
          <h2 className="text-3xl font-black tracking-tight text-[#1C1917] break-keep">
            월 14,900원 멤버십
          </h2>
          <p className="text-xs sm:text-sm font-medium text-[#57534E] break-keep">
            매일 아침 텔레그램 시그널 리포트와 개인 자산 트래커 전체 기능을 이용할 수 있습니다.
          </p>
        </div>

        <div className="p-6 sm:p-10 rounded-3xl border border-[#E8E2D8] bg-white shadow-xl space-y-7 relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-emerald-600 text-white text-[11px] font-black px-4 py-1.5 rounded-bl-2xl">
            BETA MEMBERSHIP
          </div>

          <div className="space-y-1.5 text-center pt-2">
            <div className="flex items-baseline justify-center gap-1.5">
              <span className="text-5xl font-black tracking-tight font-mono text-[#1C1917]">14,900</span>
              <span className="text-sm font-bold text-[#57534E]">원 / 30일</span>
            </div>
            <p className="text-xs text-emerald-700 font-bold">
              베타 기간 가입 후 구독을 유지하시면 월 14,900원 요금이 그대로 적용됩니다.
            </p>
          </div>

          {/* Feature List */}
          <ul className="space-y-3 text-xs sm:text-sm border-t border-[#E8E2D8] pt-5 font-medium text-[#44403C]">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>미국 S&P 500 독자 시그널 매일 아침 전송</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>명확한 매수가 · 원칙 손절가 · 익절 기준선 확정 알림</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>멤버십 전용 실시간 포착 일지 및 자산관리 포털 무제한 열람</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>멤버십 전용 단방향 텔레그램 시그널 알림 채널</span>
            </li>
          </ul>

          <button
            onClick={() => setShowCheckoutModal(true)}
            className="w-full py-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black font-extrabold text-sm transition shadow-lg shadow-emerald-500/25 active:scale-95 cursor-pointer"
          >
            멤버십 시작하기 (월 14,900원)
          </button>
        </div>
      </section>

      {/* ================================================================
          6. ACCORDION FAQ
         ================================================================ */}
      <section id="faq" className="py-16 px-4 max-w-2xl mx-auto space-y-8 scroll-mt-24">
        <div className="text-center space-y-2">
          <h3 className="text-2xl font-black tracking-tight text-[#1C1917] break-keep">
            자주 묻는 질문 (FAQ)
          </h3>
          <p className="text-xs sm:text-sm font-medium text-[#78716C]">
            궁금한 점을 미리 확인해보세요.
          </p>
        </div>

        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="rounded-2xl border border-[#E8E2D8] bg-white shadow-xs overflow-hidden transition-all"
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-bold text-xs sm:text-sm text-[#1C1917] hover:bg-[#FAF7F2] transition cursor-pointer"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-emerald-600' : 'text-[#78716C]'
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-xs sm:text-sm font-medium leading-relaxed border-t border-[#E8E2D8] bg-[#FAF7F2]/50 text-[#57534E] animate-in fade-in">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      </>
      )}
      </main>

      {/* ================================================================
          LEGAL DISCLAIMER & FOOTER
         ================================================================ */}
      <footer className="py-12 px-4 border-t border-[#E8E2D8] bg-[#F3EFE6] text-[#78716C] text-xs leading-relaxed">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="p-5 rounded-2xl border border-[#E8E2D8] bg-white space-y-2 text-[11px] font-medium text-[#57534E]">
            <p className="font-bold flex items-center gap-1.5 text-[#1C1917]">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              [금융투자상품 투자 유의사항 및 법적 면책 고지]
            </p>
            <ul className="space-y-1">
              <li>• 개별적인 투자 상담과 자금운용이 불가능합니다.</li>
              <li>• 원금 손실이 발생할 수 있으며 그 손실은 투자자에게 귀속됩니다.</li>
              <li>• 본 서비스는 정식 금융투자업자가 아니며, 유료 서비스 정식 개시 전 관련 법령(유사투자자문업 등)에 따른 사업자 및 신고 절차를 이행합니다.</li>
              <li>• 과거 성과 및 시뮬레이션 결과는 실제 수익이나 미래 성과를 보장하지 않습니다.</li>
            </ul>
            <div className="pt-2 flex flex-wrap items-center gap-4 text-[11px] font-bold text-[#1C1917]">
              <Link href="/terms" className="underline hover:text-emerald-700">이용약관 및 환불 규정</Link>
              <Link href="/privacy" className="underline hover:text-emerald-700">개인정보 처리방침</Link>
              <a href="mailto:deepalgo.official@gmail.com" className="underline hover:text-emerald-700">
                문의: deepalgo.official@gmail.com
              </a>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-medium pt-2 text-[#78716C]">
            <div className="flex items-center gap-2">
              <span className="font-black text-[#1C1917]">DEEPALGO (딥알고)</span>
              <span>•</span>
              <span>© 2026 DEEPALGO. All rights reserved.</span>
            </div>
            <p>DeepAlgo Automated Signal Engine</p>
          </div>
        </div>
      </footer>

      {/* 8. Dedicated Toss/Apple Style Auth Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        defaultMode={authModalMode}
        onSuccess={() => {
          setShowAuthModal(false);
        }}
      />

      {/* 9. VIP 14,900 Earlybird Checkout Modal */}
      <CheckoutModal
        isOpen={showCheckoutModal}
        onClose={() => setShowCheckoutModal(false)}
        user={user}
        onSuccess={() => setIsPaid(true)}
        onRequireAuth={() => {
          setShowCheckoutModal(false);
          setAuthModalMode('login');
          setShowAuthModal(true);
        }}
      />
    </div>
  );
}
