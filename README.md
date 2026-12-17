# DeepAlgo (딥알고)

미국 주식(S&P 500) 기반 공식 알고리즘 시그널 트랙레코드, 시장·종목 정량 리서치 및 개인 포트폴리오 리스크·자산관리 웹 서비스입니다.

- **배포 URL (Vercel)**: https://deepalgo-official.vercel.app/
- **서비스 개발 문서**: [DeepAlgo_서비스_개발_문서.md](./DeepAlgo_서비스_개발_문서.md)

## 주요 기능
1. **공식 시그널 트랙레코드**: 주도주 추세 돌파, 단기 과매도 Tier 1 반등 레이더·누적 일지, 미국 11대 섹터 ETF 추세 조회 및 10초 주기 실시간 시세 반영
2. **시장·종목 정량 리서치**: `SPY` 200일 이동평균선 기반 실시간 미국 시장 온도계, 개별 종목(영문 티커·한글명) 60거래일 추이·이평선·ATR%·상대강도(RS) 조회, 자체 차트 및 TradingView 듀얼 모달
3. **개인 자산관리 포털 (`/dashboard`)**: 보유 종목 등록·수정·매수일 지정·추가 매수 평단가 자동 합산, 부분/전량 매도 및 개인 청산 매매 일지(CSV 내보내기), 원·달러 전환, 섹터 집중도 분석, `SPY` 벤치마크 비교 곡선 및 최대 낙폭(MDD), 개인 리스크 기준선 추적
4. **인증·보안·결제·자동화**: Google OAuth 2.0 / 이메일 로그인, Supabase PostgreSQL RLS 및 컬럼 권한 분리, 토스페이먼츠 SDK v2 자동 결제 및 1회용 텔레그램 초대 링크 발급, Python(`engine/`) 무인 시그널 파이프라인

## 기술 스택
- **Frontend / API**: Next.js 14 (App Router), TypeScript, Tailwind CSS, Vercel
- **Auth / Database**: Supabase Auth, PostgreSQL (RLS)
- **Payment / Notification**: Toss Payments SDK v2, Telegram Bot API
- **Data Pipeline**: Python (`yfinance`, `pandas`, `numpy`), GitHub Actions (`docs/workflows/daily_signal.yml`)

> **참고**: 본 공개 저장소는 프로젝트 제출·코드 열람용으로 민감한 환경변수와 과거 커밋 이력을 제외하고 최신 소스 코드만 정리해 게시했습니다. 실제 배포 환경의 환경변수는 Vercel 및 GitHub Secrets로 분리 관리됩니다.
