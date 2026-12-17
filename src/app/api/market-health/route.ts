import { NextResponse } from 'next/server';
import { fetchMarketHealth } from '@/lib/marketHealth';

export const dynamic = 'force-dynamic';

/**
 * 미국 대표 지수 SPY 기반 시장 온도계(200일 평균선 대비 위치) 및
 * 대시보드 수익률 비교용 일별 SPY 종가 히스토리를 반환한다.
 */
export async function GET() {
  try {
    const data = await fetchMarketHealth(4000);
    if (!data) {
      return NextResponse.json(
        { success: false, error: '시장 지수 조회에 실패했습니다.' },
        { status: 502 }
      );
    }

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    console.error('Market health API error:', err);
    return NextResponse.json(
      { success: false, error: '시장 온도계 데이터를 불러오지 못했습니다.' },
      { status: 500 }
    );
  }
}
