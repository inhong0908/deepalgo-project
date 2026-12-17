# DeepAlgo (딥알고) 시스템 개발 문서 (1~40단계)

> **문서 목적**: 개인용 자동매매 시스템(`TurtleBot`)에서 검증된 데이터 수집·추적 아키텍처를 바탕으로, 일반 사용자도 개인 계좌 API 연동 없이 **공식 시그널 트랙레코드 열람, 시장·종목 정량 리서치, 본인 보유 포트폴리오의 실시간 손익·리스크 추적**을 이용할 수 있도록 구축한 B2C 웹 서비스 `DeepAlgo`의 기획, DB 보안, 결제 자동화, 무인 파이프라인 및 UI/UX 고도화 전 과정을 **40단계**로 정리한 기술 문서입니다.  
> **작성 원칙**: 매매 전략의 내부 세부 수치 공식은 제외하고, **개발 배경·시스템 설계·외부 API 연동·DB 보안(RLS)·결제 자동화·데이터 정합성 및 사용자 기능 구현 내용**을 논리적 개발 흐름에 따라 담백하게 기술했습니다.  
> **기준일**: `2026-12-17`  
> **배포 주소**: `https://deepalgo-official.vercel.app/` (`inhong0908/deepalgo`)

---

## 시스템 개요 및 아키텍처 요약

### 1. 한눈에 보는 서비스 역할
`DeepAlgo`는 개인 실계좌 자동매매 도구(`TurtleBot`)에서 검증된 분석 엔진을 일반 사용자용으로 분리·확장한 **B2C 시그널 트랙레코드 및 개인 자산관리 웹 서비스**입니다. 사용자의 증권사 계좌 권한을 요구하지 않고, ① 매일 자동 기록되는 공식 시그널(주도주 추세 돌파·단기 과매도 Tier 1) 포착·청산 이력 공개, ② 시장 온도계·개별 종목 정량 리서치·섹터 ETF 조회, ③ 로그인 회원의 보유 종목 손익·매수일 기반 리스크 기준선·청산 일지 관리, ④ 토스페이먼츠 자동 결제 및 유료 텔레그램 채널 연동을 GitHub Actions·Supabase·Vercel 기반 서버리스 아키텍처로 통합했습니다.

### 2. 핵심 기능 및 기술 스택 요약

| 구분 | 주요 구현 내용 | 적용 기술 / 모듈 |
| --- | --- | --- |
| **회원 인증·DB 보안** | Google OAuth 2.0(PKCE) 및 이메일/Magic Link 로그인, 행 단위 보안(RLS) 및 컬럼 권한 제한(`profiles`, `algo_signals` 유료·무료 분리) | Supabase Auth, PostgreSQL RLS, `scripts/rls-check.ts` |
| **자동 결제·텔레그램** | 토스페이먼츠 v2 결제위젯 및 서버 승인 검증, 30일 구독 연장, 1회용 24시간 텔레그램 초대 링크 자동 발급·재발급, 만료 자동 강등·관리자 알림 | Toss Payments SDK v2, Telegram Bot API, `orders` |
| **무인 시그널 파이프라인** | S&P 500 돌파 및 단기 과매도 Tier 1 일일 스캔, 상장폐지·저변동성 방어(`DELETE_STALE`), Supabase 동기화 및 공식 채널 모닝 브리핑 | Python (`engine/`), GitHub Actions (`daily_signal.yml`) |
| **공식 성과·정량 리서치** | `closed` 기준 공식 트랙레코드(검색·페이지네이션·과매도·섹터 ETF), `SPY` 200일선 시장 온도계, 개별 종목 정량 리서치, 자체/TradingView 듀얼 차트 | Next.js 14 App Router, `/api/quote`, `/api/stock-research`, `/api/market-health` |
| **개인 자산관리 포털** | 보유 종목 CRUD·매수일 지정·추매 평단 합산·부분/전량 매도·청산 일지(CSV), 원·달러 전환, 섹터 집중도, `SPY` 벤치마크·MDD·개인 리스크 추적 | `/dashboard`, `user_portfolios`, `user_equity_snapshots`, `/api/portfolio-risk` |

> **주요 용어 안내**: **RLS(Row Level Security)**(데이터베이스 행 단위로 본인 또는 유료 회원만 접근하도록 강제하는 보안 정책), **PKCE**(OAuth 로그인 시 인증 코드 탈취를 막는 표준 보안 절차), **Rate Limit**(특정 IP의 과도한 API 호출을 분당 횟수로 제한하는 남용 방지 장치), **MDD**(최대 낙폭, 고점 대비 최대 하락률).

---

## 단계별 개발 내역 (1~40단계)

### 1단계: 프로젝트 개발 목적 정의 및 서비스 분리 기획
- **개발 배경 및 목적**:
  1. 기존 개인용 자동매매 시스템(`TurtleBot`)은 본인 증권사 계좌의 인증 키, 예수금, 실거래 잔고를 다루므로 외부에 그대로 공개하거나 다수 사용자가 함께 사용할 수 없는 구조적 한계가 있음.
  2. 미국 증시 특성상 야간 시차와 방대한 종목 수로 인해 개인 투자자가 매일 마감 후 주도주 추세·과매도 반등 후보·시장 건전성을 일일이 점검하기 어렵다는 점에 착안해, **객관적인 공식 포착·청산 이력(Track Record)을 투명하게 제공하고 사용자가 자신의 보유 종목을 직접 관리할 수 있는 웹 서비스**를 목표로 설정함.
  3. 타인의 증권사 계좌 권한을 수집·대리 주문하거나 1:1 투자 자문에 해당하지 않는 보안·법적 경계 내에서, **단방향 시그널 정보 제공 + 사용자 자율 포트폴리오 분석 도구**로 역할을 명확히 분리함.
- **저장소 구성**: GitHub에 `inhong0908/deepalgo` 비공개 저장소를 독립 생성해 Next.js 14 웹 서비스(루트)와 Python 무인 시그널 파이프라인(`engine/`)을 함께 관리하는 구조로 설계함.

### 2단계: Supabase 프로젝트 생성 및 키 권한 분리
- Supabase 프로젝트(`deepalgo-db`)를 생성하고 실행 환경에 따라 키를 엄격히 분리함.
  - 클라이언트·SSR 공용: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - 서버 API 및 GitHub Actions 파이프라인 전용: `SUPABASE_SERVICE_ROLE_KEY`

### 3단계: 핵심 데이터베이스 테이블 스키마 설계
- 서비스 핵심 도메인에 맞춰 3종의 PostgreSQL 테이블을 설계함.
  - `profiles`: `auth.users(id)`를 외래키로 참조하는 회원 프로필(`email`, `display_name`, `tier`, `paid_until`)
  - `user_portfolios`: 회원 개인 보유 종목 장부(`user_id`, `ticker`, `shares`, `buy_price`, `notes`, `created_at`, `updated_at`)
  - `algo_signals`: 공식 알고리즘 포착·청산 이력(`ticker`, `company_name`, `entry_date`, `entry_price`, `exit_date`, `exit_price`, `return_pct`, `max_return_pct`, `status`, `signal_type`, `stop_loss`, `take_profit`)

### 4단계: 회원가입 자동 트리거 및 초기 RLS 설정
- `auth.users`에 신규 회원이 생성될 때 `public.profiles`에 기본 `'free'` 등급 행을 자동 삽입하는 PostgreSQL 트리거(`handle_new_user`)를 구성함.
- `user_portfolios` 테이블에 본인(`auth.uid() = user_id`)의 데이터만 조회·등록·수정·삭제할 수 있도록 행 단위 보안(RLS)을 활성화함.

### 5단계: Next.js 14 코드베이스 초기화 및 인증 유틸리티 구축
- `create-next-app` 기반으로 Next.js 14(App Router, TypeScript, Tailwind CSS) 및 `@supabase/supabase-js`, `@supabase/ssr`, `lucide-react` 환경을 구축함.
- 브라우저 컴포넌트용(`src/lib/supabase/client.ts`), 서버 컴포넌트·API Route용 쿠키 기반(`src/lib/supabase/server.ts`), 세션 쿠키 자동 갱신용 미들웨어(`src/middleware.ts`)를 분리 구현함.

### 6단계: 웜 아이보리 디자인 시스템 및 글로벌 메타데이터 구성
- 장시간 리서치 화면 열람 시 눈의 피로를 줄이기 위해 웜 아이보리 배경(`#FBF9F5`), 딥 차콜 본문(`#1C1917`), 에메랄드 포인트(`#059669`) 팔레트를 `globals.css`와 `layout.tsx`에 정의함.
- Pretendard Variable 웹폰트, 파비콘·로고, SEO 공개 메타데이터(`robots: index, follow`)를 설정함.

### 7단계: Google OAuth 2.0 연동 및 PKCE 콜백 라우트 구현
- Google Cloud Console에서 웹 애플리케이션 OAuth 2.0 클라이언트를 발급받고 Supabase Auth Google Provider와 연결함.
- `/auth/callback/route.ts`에서 인증 코드(`code`)를 `exchangeCodeForSession()`으로 세션 쿠키에 교환 저장한 뒤 요청 경로(`/dashboard` 등)로 리다이렉트하며, 실패 시 `/login?error=auth_failed`로 안내함.

### 8단계: 통합 로그인·회원가입 모달(`AuthModal.tsx`) 및 `/login` 페이지
- 랜딩페이지와 대시보드를 벗어나지 않고 인증할 수 있도록 Google 원클릭 로그인, 이메일·비밀번호 회원가입/로그인 전환, 비밀번호 없는 Magic Link(`signInWithOtp`)를 통합한 `AuthModal.tsx`를 구현함.
- 이미 로그인된 사용자가 `/login`에 직접 접근하면 `/dashboard`로 자동 이동하도록 분기함.

### 9단계: 실시간 미국 주식 시세·환율 API 및 남용 방지 (`/api/quote`)
- 단일(`?ticker=AAPL`) 및 다중(`?tickers=NVDA,PLTR,TSLA`) 요청을 처리하는 `/api/quote/route.ts`를 구현함.
- Yahoo Finance v8 통합 시세(SIP) 우선 조회 + `Finnhub` 폴백, 직전 종가 보정, `USDKRW=X` 실시간 원/달러 환율 병렬 조회를 적용함.
- 티커 정규식(`^[A-Z0-9.\-=^]{1,12}$`) 검증, 요청당 최대 20종목 제한, IP 기준 분당 60회 Rate Limit(`429`), `s-maxage=30` CDN 캐싱 및 장애 시 직전 캐시(`stale: true`) 폴백으로 안정성을 확보함.

### 10단계: 미국 전 거래소 티커·한글명 검색 API 구축 (`/api/ticker-search`, `stockNames.ts`)
- 로컬 주요 종목 사전(`STOCK_CATALOG`)과 Yahoo Finance 종목 검색을 결합해 NASDAQ·NYSE·NYSEArca·AMEX/BATS 전 거래소 종목 및 ETF를 영문 티커·한글명으로 최대 20건까지 조회할 수 있도록 구축함.
- 검색어가 비어 있는 상태에서는 불필요한 추천 목록 요청이나 드롭다운을 열지 않고 `[]`를 반환하도록 설계해 초기 화면 혼선을 방지함.

### 11단계: 공식 시그널 트랙레코드 컴포넌트 구축 (`SignalTrackRecord.tsx`)
- `algo_signals` 테이블의 공식 포착·청산 데이터를 조회해 진입가, 손절선, 현재가·청산가, 최고 수익률, 실현 수익률, 상태 뱃지(`보유 중`, `익절 완료`, `손절 기준 도달`)를 렌더링하고 10초 주기로 실시간 시세를 반영함.
- 티커·종목명·날짜 검색창, 20건 단위 페이지네이션, 상태 필터(`전체 | 보유 중 | 익절 | 손절`) 및 수익률·최신순 정렬을 제공하고 불필요한 순위 뱃지 로직을 배제해 가독성을 높임.

### 12단계: B2C 랜딩페이지 및 인터랙티브 캔들 시뮬레이션 구축 (`src/app/page.tsx`)
- 서비스 소개 Hero, 공식 트랙레코드 섹션, 인터랙티브 SVG 캔들 차트 시뮬레이션(장기 추세 익절 시나리오 vs 돌파 실패 손절 시나리오 전환 비교), 멤버십 안내, FAQ 아코디언, 면책 고지 푸터로 구성된 랜딩페이지를 구축함.

### 13단계: 구독자 개인 자산관리 포털 구축 (`/dashboard`)
- 로그인 회원은 Supabase `user_portfolios` 테이블을, 비로그인 체험 사용자는 `localStorage('deepalgo_portfolio')`를 통해 보유 종목을 관리하고 실시간 원화·달러 전환 평가손익을 확인할 수 있도록 구현함.
- 상단 헤더에 `display_name`(호버 시 전체 이메일 툴팁)을 표시하고, 공식 `algo_signals` 활성 종목과 매칭되는 보유 종목이 있을 때만 매칭 열과 사실 확인 뱃지를 노출함.

### 14단계: 대시보드 매매 관리 기능 구현 (수정·추매 평단 합산·개인 청산 일지)
- **보유 종목 수정·매수일 지정 및 추매 합산**: 등록된 종목의 수량·매수단가·매수일(산 날짜)·메모를 입력·수정하는 모달과, 이미 보유 중인 티커를 추가 입력할 때 가중평균 매수단가를 자동 계산해 합산(또는 별도 행 분리)하는 기능을 구축함. 과거 매수일 지정 시 해당 시점 이후 최고가 추적(`+8%`·`-4.0N`)과 과거 스냅샷 백필에 즉시 반영되도록 연동함.
- **부분/전량 매도 및 개인 청산 일지**: 보유 종목별 매도 모달(50% 분할/전량, 매도 사유, 복기 메모, 예상 실현 손익 미리보기)과 개인 청산 매매 일지(총 청산·승률·누적 실현 손익·평균 손익비·UTF-8 CSV 내보내기)를 대시보드에 통합함.

### 15단계: 초기 수동 신청(`/api/apply`) 보안 감사 및 토스페이먼츠 자동 결제 전환
- PG 연동 전 초기 MVP로 구축했던 수동 입금 신청(`/api/apply`)의 코드 보안 감사(폴백 키 제거, 서버 세션 검증, `escapeHtml()` 정제)를 거친 뒤, 장기 무인 운영에 맞춰 `/api/apply`를 `410 Gone`으로 영구 비활성화함.
- `orders` 테이블(본인 조회만 허용, 쓰기는 서버 `service role` 전용)과 토스페이먼츠 SDK v2 결제위젯(`CheckoutModal.tsx`), 서버 승인 검증(`/api/payment/confirm`), `paid_until` 30일 연장, 텔레그램 1회용 초대 링크(`member_limit=1`, 24시간 만료) 자동 발급 및 `/payment/success`·`/payment/fail`을 구현함.

### 16단계: 멤버십 상태 조회 및 초대 링크 재발급 (`/api/payment/status`, `/api/telegram/reissue`)
- `/dashboard`에 멤버십 만료 D-day와 전용 채널 입장 버튼을 표시하고, 링크 만료 시 유료 회원이 직접 새 24시간 1회용 입장 링크를 재발급받을 수 있는 `POST /api/telegram/reissue`(`src/lib/telegram.ts`) API를 구현함.

### 17단계: Python 무인 시그널 엔진 및 방어 필터 구축 (`engine/`)
- `engine/scanner.py`: 한국 시간(`UTC+9`) 및 미국 동부 시간(`America/New_York`) 완료 정규장 기준으로 `SPY` 휴장일·시장 국면을 판별하고, S&P 500 전 종목 스캔 및 M&A 가격고정·거래정지 방어(`ATR% >= 0.6%`, 거래량·최신 봉 검증, `DELETE_STALE` 비활성 정리)를 수행함.
- `engine/sync_signals.py`, `telegram_sender.py`, `run_pipeline.py`: Python 표준 `urllib.request` 기반 Supabase REST 동기화(한글 필터 파라미터 퍼센트 인코딩 적용) 및 텔레그램 공식 채널 모닝 브리핑 자동 발송을 구축함.

### 18단계: 단기 과매도 Tier 1 추적 엔진 연동 (`engine/dip_tracker.py`)
- `dip_tracker.py`를 `run_pipeline.py`에 통합해 Tier 1 과매도 포착 종목을 `algo_signals`에 누적 기록하고, 손절가 이탈·1차 목표가 도달·D+4 타임스톱 결과를 일봉 기준으로 자동 추적·청산하도록 구현함.
- 진입일은 완료된 미국 거래일 기준 다음 달력일로 산정해 수동 실행 시점과 무관하게 `D+1`이 정확히 계산되도록 보정하고, 거래정지·데이터 정체 종목 정리(`DELETE_STALE`)를 추가함.

### 19단계: 수익 보호 활성화 기준(`+8.0%`) 종가 판정 통일
- 장중 일시적 고점 변동으로 인해 수익 보호 및 추적 익절이 조기 활성화되는 문제를 막기 위해, `engine/scanner.py`와 대시보드 리스크 계산기 모두 **정규장 마감 종가 수익률 `>= +8.0%`** 기준으로 활성화 여부를 판정하도록 통일함.

### 20단계: GitHub Actions 6단계 슬라이딩 크론 및 실패 경보 (`daily_signal.yml`)
- GitHub Actions 무료 플랜의 크론 큐 지연을 우회하기 위해 `16:15~21:17 UTC` 구간에 6단계 사전 크론을 배치하고 `TurtleBot`의 Vercel Cron(`/api/cron/trigger`)과 이중화함.
- `06:00 KST` 이전 조기 종료, `engine/last_heartbeat.txt` 대조를 통한 당일 중복 방지 및 60일 자동 중지 예방, 실패 시 `if: failure()` 관리자 경보 스텝을 적용함.

### 21단계: 구독 만료 자동 전환 및 관리자 알림 (`engine/run_pipeline.py`)
- 일일 무인 파이프라인 최종 단계에 `process_subscription_expirations()`를 추가해 `paid_until < now()` 회원을 `tier = 'free'`로 자동 강등하고, 만료 D-3 및 당일 만료 목록을 공개 채널이 아닌 관리자 전용 텔레그램(`ADMIN_CHAT_ID`)으로만 발송하도록 분리함.

### 22단계: DB 보안 패치 — RLS·컬럼 권한 제한·유료 시그널 분리
- `profiles`의 전체 공개 `SELECT` 정책을 삭제하고 본인 행 조회만 허용했으며, `authenticated` 역할의 `UPDATE` 권한을 `display_name`으로만 제한해 `tier`와 `paid_until` 임의 변조를 차단함.
- `handle_new_user()`에 `SET search_path = ''`를 명시하고 `public.is_paid_member()` 함수를 정의해, 비로그인·무료 회원은 `algo_signals`의 `closed` 이력만 조회하고 유료 회원만 `active` 시그널을 열람하도록 분리했으며 `scripts/rls-check.ts`로 4가지 권한 케이스를 검증함.

### 23단계: 비유료 잠금 UX 및 활성 시그널 건수 분리 (`/api/signals/active-count`)
- 22단계 RLS 적용에 따라 비유료 사용자에게는 진행 중(`active`) 시그널 티커를 블러·잠금 처리해 노출하되, `/api/signals/active-count`로 활성 건수만 별도 조회해 현황 파악이 가능하도록 구현함.

### 24단계: Vercel 프로덕션 배포 및 OAuth Redirect URL 구성
- `https://deepalgo-official.vercel.app/`에 프로덕션 배포를 연결하고 브라우저 공개용(`Config`)과 서버 전용(`Secret`) 환경변수를 분리 등록했으며, Google Cloud Console과 Supabase Auth `Redirect URLs`에 프로덕션 도메인을 등록함.

### 25단계: 투자자 보호 기준 정비, 어조 통일 및 통계 기준 일치
- 과거 백테스트 사례(`BACKTEST_SIGNALS`)를 공식 실거래 일지 표와 분리해 `과거 데이터 시뮬레이션` 섹션으로 옮기고 `가상 성과` 뱃지 및 수수료·세금·슬리피지 미반영 고지를 부착함.
- 랜딩페이지 요약 통계(`page.tsx`, `HomeLandingClient.tsx`)와 `SignalTrackRecord.tsx` 모두 `과매도` 시그널을 제외한 주도주 돌파 `closed` 실제 기록만으로 산출하도록 기준을 일치시키고 표본 수·기간을 명시함.
- `/privacy`·`/terms` 페이지와 유사투자자문업 법적 고지 3종, 공식 문의처(`deepalgo.official@gmail.com`)를 연결했으며, 과장 표현과 이모지를 제거하고 프론트엔드 내 내부 전략 파라미터 비노출을 점검함.

### 26단계: 상단 Sticky 탭 네비게이션 및 URL 쿼리(`?tab=`) 동기화 (`HomeLandingClient.tsx`)
- 긴 단일 스크롤 방식에서 상단 고정 탭(`서비스 개요 | 포착 성과 기록 | 종목 리서치 | 차트 시뮬레이션 | 멤버십 · FAQ`) 구조로 개편하고 `?tab=` 쿼리 파라미터를 동기화해 새로고침 후에도 활성 탭이 유지되도록 개선함.

### 27단계: 실시간 미국 시장 온도계 위젯 (`MarketThermometer.tsx`, `/api/market-health`)
- `SPY` 1년 일봉을 기준으로 200일 이동평균선 대비 이격도와 시장 상태(`상승 우호 구간` / `방어 경계 구간`) 및 일별 종가 히스토리를 반환하는 `/api/market-health`를 구축하고 포착 성과 탭 및 `/dashboard` 상단에 배치함.

### 28단계: 회원별 일일 자산 스냅샷 테이블 구축 (`user_equity_snapshots`)
- `supabase/migrations/20261128_user_equity_snapshots.sql`로 회원별 평일 평가자산·투자원금·손익·환율 스냅샷 테이블(`UNIQUE (user_id, snapshot_date)`) 및 본인 전용 RLS 정책을 생성함.

### 29단계: 과거 평일 자산 스냅샷 자동 백필 (`/api/historical-closes`)
- 회원이 며칠간 대시보드에 접속하지 않아 비어 있던 평일 구간을 보유 종목의 최근 3개월 일봉 종가 및 `USDKRW=X` 일별 환율로 자동 복원해 자산 곡선의 단절을 메움.

### 30단계: `/dashboard` 내 자산 누적 그래프 및 벤치마크·MDD 분석
- 평일(KST) 스냅샷 자동 `upsert`(`localStorage` 폴백 포함), 총 평가자산/누적 손익 전환, 원·달러 연동 SVG 그래프를 구현함.
- 3차 베지어 부드러운 곡선, 자동 스케일링 Y축 눈금, 스크롤 가능한 X축 날짜 눈금, 호버·터치 툴팁과 함께 동일 원금 기준 `SPY` 벤치마크 비교 곡선(점선), 기간 필터(`1M`/`3M`/`6M`/`1Y`/`ALL`), 최대 낙폭(MDD)·현재 낙폭 요약 지표를 통합함.

### 31단계: 종목별 정량 리서치 검색기 (`StockResearchPanel.tsx`, `/api/stock-research`)
- `?tab=research` 탭에서 영문 티커나 한글 종목명을 입력하면 60거래일 주가 추이(3차 베지어 곡선 스파크라인), 50·200일 이동평균선 정배열 여부 및 이격도, 52주 위치, 20일 `ATR%`, `SPY` 대비 60일 상대강도(RS)를 객관적 수치로 즉시 조회할 수 있도록 구축함.
- 빈 검색어 상태에서 불필요한 자동완성 요청이나 드롭다운이 열리지 않도록 검색 UX를 통일함.

### 32단계: 보유 포트폴리오 섹터 집중도 분석 (`/api/ticker-sectors`)
- `STOCK_CATALOG` 로컬 사전과 Yahoo 검색 폴백을 결합해 보유 종목의 섹터를 한글로 자동 분류하고, `/dashboard`에 섹터별 비중 누적 바와 단일 섹터 50% 이상 집중 구간 안내 배지를 추가함.

### 33단계: 전략 라인업 다각화 (`과매도` + `미국 11대 섹터 ETF`)
- `/api/oversold-radar` 및 `/api/sector-etfs`를 구축하고 `SignalTrackRecord.tsx` 내에 **`주도주 추세 돌파 | 단기 과매도 반등 | 미국 섹터 ETF 추세`** 3종 전략 라인업 서브탭을 구성해 시장 국면별 관찰 종목(1차·2차 목표가, 손절가 포함)과 섹터 순환 추세를 함께 제공함.

### 34단계: 보유 종목 개인 리스크 추적 API 구축 (`/api/portfolio-risk`)
- 회원 개인 보유 종목별 손절 기준선, 수익 보호 활성화 여부, 추적 익절선을 산출하는 `/api/portfolio-risk`를 구현해 `/dashboard` 장부에 실시간 표시함.
- 동일 티커 복수 포지션 등록 시 Yahoo `range=2y` 일봉 조회를 티커당 1회로 중복 제거해 응답 속도를 개선하고, 최대 40개 포지션(`Cache-Control: private, max-age=60`)까지 안정적으로 지원함.

### 35단계: 자체 캔들·추세 차트 및 TradingView 듀얼 교차검증 모달 (`TradingViewModal.tsx`)
- `GET /api/stock-chart` 일봉 OHLCV + 실시간가 동기화 API와 `TradingViewModal.tsx`를 구축해 포착 성과 목록과 `/dashboard` 보유 종목 클릭 시 자체 차트 및 기준선 오버레이(진입가·손절선·추적익절선·목표가)를 띄우고, 데이터 조회 지연 시 TradingView 공식 위젯으로 자동 전환되도록 구현함.

### 36단계: 정적 검증 및 프로덕션 빌드 확인
- Python 엔진 전 모듈(`scanner.py`, `dip_tracker.py`, `sync_signals.py`, `telegram_sender.py`, `run_pipeline.py`) `py_compile`, TypeScript `tsc --noEmit`, Next.js `next build` 통과를 확인함.

### 37단계: 보안·권한 및 API 라이브 응답 검증
- 라이브 환경에서 `scripts/rls-check.ts` 4개 권한 케이스, `/`, `/dashboard`, `/privacy`, `/terms`, `/api/quote`, `/api/ticker-search`, `/api/portfolio-risk`의 HTTP `200` 응답 및 캐시·예외 폴백 동작을 검증함.

### 38단계: 무인 파이프라인 연속 운용 점검
- GitHub Actions `daily_signal.yml` 실행 시 S&P 500 스캔, `dip_tracker.py` 동기화, `last_heartbeat.txt` 갱신 커밋, 구독 만료 점검 및 공식 텔레그램 채널 브리핑이 1일 1회 정상 동작함을 확인함.

### 39단계: TurtleBot과의 이원화 운영 구조 확립
- 개인 실계좌 자동매매 시스템(`TurtleBot`)과 B2C 웹 서비스(`DeepAlgo`) 간의 저장소·인증키·권한·결제 경계를 완전히 분리해 안전하게 병행 운영할 수 있는 기반을 완성함.

### 40단계: 현재 운영 현황 요약 및 후속 확장 기반 확보
- 시그널 트랙레코드, 시장·종목 정량 리서치, 토스페이먼츠 결제 및 구독 만료 자동화, 개인 포트폴리오 리스크 관리·매매 일지 기능이 프로덕션 환경에서 정상 가동 중이며, 추후 확장을 위한 운영·고도화 로드맵을 별도 문서로 정리함.
