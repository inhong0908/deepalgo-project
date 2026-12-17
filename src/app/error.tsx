'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('App error boundary caught:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-white p-7 shadow-xl text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-black text-[#1C1917]">화면을 불러오는 중 일시적 오류가 발생했습니다</h2>
          <p className="text-xs text-[#78716C] leading-relaxed">
            탭 전환이나 네트워크 지연으로 일시적 오류가 발생했을 수 있습니다. 아래 버튼으로 즉시 복구할 수 있습니다.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>다시 불러오기</span>
          </button>
          <Link
            href="/"
            className="flex-1 py-3 px-4 rounded-xl border border-[#E8E2D8] bg-[#FBF9F5] hover:bg-[#F5EFE6] text-[#1C1917] font-bold text-xs flex items-center justify-center gap-1.5 transition"
          >
            <Home className="w-4 h-4" />
            <span>홈으로 이동</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
