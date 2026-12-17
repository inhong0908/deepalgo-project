'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';

function PaymentFailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const message = searchParams.get('message') || '결제가 취소되었거나 실패했습니다.';
  const code = searchParams.get('code') || '';
  const [showToast, setShowToast] = useState(true);

  useEffect(() => {
    const t1 = setTimeout(() => setShowToast(false), 3000);
    const t2 = setTimeout(() => router.replace('/dashboard'), 3200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex flex-col items-center justify-center p-4 relative">
      {showToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-rose-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-4">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>결제에 실패했습니다: {message}</span>
        </div>
      )}

      <div className="w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-8 shadow-xl space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-xl font-black text-[#1C1917]">결제가 완료되지 않았습니다</h2>
          <p className="text-xs text-rose-600 font-medium">{message}</p>
          {code && <p className="text-[11px] font-mono text-[#A8A29E]">오류 코드: {code}</p>}
        </div>

        <p className="text-xs text-[#78716C]">잠시 후 대시보드로 자동 이동합니다...</p>

        <Link
          href="/dashboard"
          className="w-full py-3 rounded-xl bg-[#1C1917] hover:bg-[#44403C] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
        >
          <span>지금 대시보드로 돌아가기</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

export default function PaymentFailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-rose-600 animate-spin" />
        </div>
      }
    >
      <PaymentFailContent />
    </Suspense>
  );
}
