export interface StockCatalogItem {
  symbol: string;
  name: string;
  koName?: string;
  exchange: string;
  sector?: string;
}

const YAHOO_SECTOR_KO: Record<string, string> = {
  'Technology': 'IT · 반도체 · 소프트웨어',
  'Healthcare': '바이오 · 헬스케어',
  'Financial Services': '금융 · 핀테크 · 결제',
  'Consumer Cyclical': '소비재 · 전기차 · 플랫폼',
  'Consumer Defensive': '필수소비재 · 배당',
  'Communication Services': '커뮤니케이션 · 미디어',
  'Industrials': '산업재 · 방산 · 운송',
  'Energy': '에너지 · 원자재',
  'Basic Materials': '소재 · 화학',
  'Utilities': '유틸리티 · 전력',
  'Real Estate': '리츠 · 부동산',
};

// 한국 투자자가 자주 조회·보유하는 미국 주요 종목·ETF 사전
export const STOCK_CATALOG: StockCatalogItem[] = [
  { symbol: 'NVDA', name: 'NVIDIA Corporation', koName: '엔비디아', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'AAPL', name: 'Apple Inc.', koName: '애플', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', koName: '마이크로소프트', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', koName: '테슬라', exchange: 'NASDAQ', sector: '소비재 · 전기차 · 플랫폼' },
  { symbol: 'AMZN', name: 'Amazon.com, Inc.', koName: '아마존', exchange: 'NASDAQ', sector: '소비재 · 전기차 · 플랫폼' },
  { symbol: 'GOOGL', name: 'Alphabet Inc. (Class A)', koName: '구글 알파벳A', exchange: 'NASDAQ', sector: '커뮤니케이션 · 미디어' },
  { symbol: 'GOOG', name: 'Alphabet Inc. (Class C)', koName: '구글 알파벳C', exchange: 'NASDAQ', sector: '커뮤니케이션 · 미디어' },
  { symbol: 'META', name: 'Meta Platforms, Inc.', koName: '메타 (페이스북)', exchange: 'NASDAQ', sector: '커뮤니케이션 · 미디어' },
  { symbol: 'PLTR', name: 'Palantir Technologies Inc.', koName: '팔란티어', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'AVGO', name: 'Broadcom Inc.', koName: '브로드컴', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'AMD', name: 'Advanced Micro Devices, Inc.', koName: 'AMD', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'INTC', name: 'Intel Corporation', koName: '인텔', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'QCOM', name: 'QUALCOMM Incorporated', koName: '퀄컴', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'MU', name: 'Micron Technology, Inc.', koName: '마이크론', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'TSM', name: 'Taiwan Semiconductor Mfg.', koName: 'TSMC', exchange: 'NYSE', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'ASML', name: 'ASML Holding N.V.', koName: 'ASML', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'ARM', name: 'Arm Holdings plc', koName: 'ARM', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'NFLX', name: 'Netflix, Inc.', koName: '넷플릭스', exchange: 'NASDAQ', sector: '커뮤니케이션 · 미디어' },
  { symbol: 'COST', name: 'Costco Wholesale Corporation', koName: '코스트코', exchange: 'NASDAQ', sector: '필수소비재 · 배당' },
  { symbol: 'WMT', name: 'Walmart Inc.', koName: '월마트', exchange: 'NYSE', sector: '필수소비재 · 배당' },
  { symbol: 'LLY', name: 'Eli Lilly and Company', koName: '일라이릴리', exchange: 'NYSE', sector: '바이오 · 헬스케어' },
  { symbol: 'UNH', name: 'UnitedHealth Group Inc.', koName: '유나이티드헬스', exchange: 'NYSE', sector: '바이오 · 헬스케어' },
  { symbol: 'JNJ', name: 'Johnson & Johnson', koName: '존슨앤존슨', exchange: 'NYSE', sector: '바이오 · 헬스케어' },
  { symbol: 'BRK-B', name: 'Berkshire Hathaway Inc. (B)', koName: '버크셔 해서웨이 B', exchange: 'NYSE', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', koName: 'JP모건', exchange: 'NYSE', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'V', name: 'Visa Inc.', koName: '비자', exchange: 'NYSE', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'MA', name: 'Mastercard Incorporated', koName: '마스터카드', exchange: 'NYSE', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'O', name: 'Realty Income Corporation', koName: '리얼티인컴', exchange: 'NYSE', sector: '리츠 · 부동산' },
  { symbol: 'KO', name: 'The Coca-Cola Company', koName: '코카콜라', exchange: 'NYSE', sector: '필수소비재 · 배당' },
  { symbol: 'PEP', name: 'PepsiCo, Inc.', koName: '펩시코', exchange: 'NASDAQ', sector: '필수소비재 · 배당' },
  { symbol: 'SBUX', name: 'Starbucks Corporation', koName: '스타벅스', exchange: 'NASDAQ', sector: '소비재 · 전기차 · 플랫폼' },
  { symbol: 'MCD', name: "McDonald's Corporation", koName: '맥도날드', exchange: 'NYSE', sector: '소비재 · 전기차 · 플랫폼' },
  { symbol: 'DIS', name: 'The Walt Disney Company', koName: '디즈니', exchange: 'NYSE', sector: '커뮤니케이션 · 미디어' },
  { symbol: 'ORCL', name: 'Oracle Corporation', koName: '오라클', exchange: 'NYSE', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'CRM', name: 'Salesforce, Inc.', koName: '세일즈포스', exchange: 'NYSE', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'APP', name: 'AppLovin Corporation', koName: '앱러빈', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'IONQ', name: 'IonQ, Inc.', koName: '아이온큐', exchange: 'NYSE', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'COIN', name: 'Coinbase Global, Inc.', koName: '코인베이스', exchange: 'NASDAQ', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'HOOD', name: 'Robinhood Markets, Inc.', koName: '로빈후드', exchange: 'NASDAQ', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'SMCI', name: 'Super Micro Computer, Inc.', koName: '슈퍼마이크로컴퓨터', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'CRWD', name: 'CrowdStrike Holdings, Inc.', koName: '크라우드스트라이크', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'PANW', name: 'Palo Alto Networks, Inc.', koName: '팔로알토 네트웍스', exchange: 'NASDAQ', sector: 'IT · 반도체 · 소프트웨어' },
  { symbol: 'UBER', name: 'Uber Technologies, Inc.', koName: '우버', exchange: 'NYSE', sector: '산업재 · 방산 · 운송' },
  { symbol: 'NDAQ', name: 'Nasdaq, Inc.', koName: '나스닥', exchange: 'NASDAQ', sector: '금융 · 핀테크 · 결제' },
  { symbol: 'LH', name: 'Labcorp Holdings Inc.', koName: '랩코프', exchange: 'NYSE', sector: '바이오 · 헬스케어' },
  { symbol: 'RVTY', name: 'Revvity, Inc.', koName: '레비티', exchange: 'NYSE', sector: '바이오 · 헬스케어' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', koName: 'S&P 500 지수 ETF', exchange: 'NYSEArca', sector: '지수 · 배당 ETF' },
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', koName: '뱅가드 S&P 500 ETF', exchange: 'NYSEArca', sector: '지수 · 배당 ETF' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', koName: '나스닥 100 ETF', exchange: 'NASDAQ', sector: '지수 · 배당 ETF' },
  { symbol: 'SCHD', name: 'Schwab US Dividend Equity ETF', koName: '슈드 미국 배당주 ETF', exchange: 'NYSEArca', sector: '지수 · 배당 ETF' },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury Bond ETF', koName: '미국 20년 장기국채 ETF', exchange: 'NASDAQ', sector: '채권 · 거시 ETF' },
];

export const STOCK_BY_SYMBOL = new Map<string, StockCatalogItem>(
  STOCK_CATALOG.map((item) => [item.symbol.toUpperCase(), item])
);

export function formatStockLabel(symbol: string, englishName?: string): string {
  const clean = (symbol || '').trim().toUpperCase();
  const known = STOCK_BY_SYMBOL.get(clean);
  if (known) {
    return known.koName ? `${known.name} (${known.koName})` : known.name;
  }
  return englishName || '';
}

export function translateYahooSector(sectorDisp?: string): string {
  if (!sectorDisp) return '기타 · 개별 종목';
  return YAHOO_SECTOR_KO[sectorDisp.trim()] || sectorDisp.trim();
}
