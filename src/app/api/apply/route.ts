import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: '멤버십 결제가 토스페이먼츠로 전환되었습니다. 결제 모달을 이용해 주세요.',
    },
    { status: 410 }
  );
}
