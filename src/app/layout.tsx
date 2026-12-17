import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "딥알고 (DeepAlgo) | S&P 500 퀀트 모멘텀 리서치 & 포트폴리오 트래커",
  description: "미국 S&P 500 대형주의 정량적 모멘텀 시그널과 리스크 기준선을 매일 산출해 제공하는 퀀트 리서치 및 자산 기록 플랫폼입니다.",
  icons: {
    icon: [
      { url: '/favicon.ico?v=2' },
      { url: '/deepalgo_logo.png?v=2', type: 'image/png' }
    ],
    shortcut: '/favicon.ico?v=2',
    apple: '/deepalgo_logo.png?v=2',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#FBF9F5" />
        <meta name="robots" content="index, follow" />
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"
        />
      </head>
      <body className="antialiased bg-[#FBF9F5] text-[#1C1917] min-h-screen selection:bg-emerald-500/20 selection:text-emerald-700">
        {children}
      </body>
    </html>
  );
}
