'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-md rounded-3xl border border-[#E8E2D8] bg-white p-7 shadow-xl text-center space-y-5">
          <h2 className="text-lg font-black text-[#1C1917]">일시적인 화면 오류가 발생했습니다</h2>
          <p className="text-xs text-[#78716C] leading-relaxed">
            새로고침하거나 홈으로 이동하면 정상 화면으로 복구됩니다.
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"
            >
              다시 시도
            </button>
            <a
              href="/"
              className="flex-1 py-3 px-4 rounded-xl border border-[#E8E2D8] bg-[#FBF9F5] text-[#1C1917] font-bold text-xs flex items-center justify-center"
            >
              홈으로 이동
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
