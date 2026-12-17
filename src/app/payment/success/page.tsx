'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  Send,
  ArrowRight,
  AlertCircle,
  Loader2,
  ShieldCheck,
  BarChart3,
} from 'lucide-react';

function PaymentSuccessContent() {
  const searchParams = useSearchParams();
  const paymentKey = searchParams.get('paymentKey') || '';
  const orderId = searchParams.get('orderId') || '';
  const amount = searchParams.get('amount') || '';

  const calledRef = useRef(false);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<{
    orderId: string;
    amount: number;
    inviteLink: string | null;
    paidUntil: string | null;
    testMode?: boolean;
  } | null>(null);

  useEffect(() => {
    if (calledRef.current) return;
    if (!paymentKey || !orderId || !amount) {
      setStatus('error');
      setErrorMsg('결제 승인에 필요한 정보가 누락되었습니다.');
      return;
    }
    calledRef.current = true;

    async function confirm() {
      try {
        const res = await fetch('/api/payment/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentKey,
            orderId,
            amount: Number(amount),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setStatus('error');
          setErrorMsg(data.error || '결제 승인에 실패했습니다.');
          return;
        }
        setResult(data);
        setStatus('success');
      } catch (err) {
        console.error(err);
        setStatus('error');
        setErrorMsg('서버 연결 중 오류가 발생했습니다.');
      }
    }

    confirm();
  }, [paymentKey, orderId, amount]);

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-8 shadow-xl space-y-6 text-center">
        {status === 'loading' && (
          <div className="py-10 space-y-4">
            <Loader2 className="w-10 h-10 text-emerald-600 animate-spin mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-[#1C1917]">결제를 승인하고 있습니다...</h2>
              <p className="text-xs text-[#78716C]">
                토스페이먼츠 승인 확인 후 멤버십과 전용 입장 링크를 즉시 발급합니다.
              </p>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="py-6 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
              <AlertCircle className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-black text-[#1C1917]">결제 승인에 실패했습니다</h2>
              <p className="text-xs text-rose-600 font-medium">{errorMsg}</p>
            </div>
            <div className="space-y-2 pt-2">
              <Link
                href="/dashboard"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <span>대시보드로 돌아가기</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/"
                className="w-full py-2.5 rounded-xl border border-[#E8E2D8] bg-[#FBF9F5] text-[#57534E] font-semibold text-xs block hover:bg-[#F5EFE6] transition"
              >
                메인 페이지로 이동
              </Link>
            </div>
          </div>
        )}

        {status === 'success' && result && (
          <div className="space-y-5">
            <div className="w-16 h-16 rounded-3xl bg-emerald-100 text-emerald-700 border border-emerald-300 flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  결제 및 정회원 활성화 완료
                </span>
                {result.testMode && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#0064FF] border border-blue-200">
                    테스트 결제
                  </span>
                )}
              </div>
              <h2 className="text-2xl font-black text-[#1C1917]">딥알고 멤버십을 환영합니다!</h2>
              <p className="text-xs text-[#78716C] leading-relaxed">
                실시간 포착 시그널 열람 권한이 즉시 활성화되었습니다.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#E8E2D8] text-xs space-y-2 text-left">
              <div className="flex justify-between">
                <span className="text-[#78716C]">주문번호</span>
                <span className="font-mono font-semibold text-[#1C1917]">{result.orderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#78716C]">결제금액</span>
                <span className="font-mono font-bold text-emerald-700">{result.amount.toLocaleString()}원</span>
              </div>
              {result.paidUntil && (
                <div className="flex justify-between">
                  <span className="text-[#78716C]">이용 만료일</span>
                  <span className="font-mono font-semibold text-[#1C1917]">
                    {new Date(result.paidUntil).toLocaleDateString('ko-KR')}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-1">
              {result.inviteLink ? (
                <a
                  href={result.inviteLink}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition"
                >
                  <Send className="w-4 h-4" />
                  <span>공식 텔레그램 채널 1회용 입장 링크 열기</span>
                </a>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  텔레그램 봇 채널 초대 권한이 설정되면 이 자리에 1회용 입장 링크가 표시됩니다.
                </div>
              )}

              <Link
                href="/dashboard"
                className="w-full py-3 rounded-xl border border-[#E8E2D8] bg-white hover:bg-[#F5EFE6] text-[#1C1917] font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <BarChart3 className="w-4 h-4 text-emerald-600" />
                <span>내 자산관리 대시보드로 이동</span>
              </Link>
            </div>

            <div className="flex items-center justify-center gap-1 text-[10px] text-[#A8A29E]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>1회용 초대 링크는 보안상 1명 입장 후 자동 만료됩니다</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
        </div>
      }
    >
      <PaymentSuccessContent />
    </Suspense>
  );
}
