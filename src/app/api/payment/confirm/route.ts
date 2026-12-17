import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createOneTimeInviteLink } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

const EXPECTED_AMOUNT = 14900;
const TOSS_SECRET_KEY = process.env.TOSS_SECRET_KEY || '';
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN || '';
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || '';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function POST(request: Request) {
  try {
    // 1. 로그인 세션 검증
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json(
        { success: false, error: '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const paymentKey = typeof body?.paymentKey === 'string' ? body.paymentKey.trim() : '';
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    const amount = Number(body?.amount);

    if (!paymentKey || !orderId || !Number.isFinite(amount)) {
      return NextResponse.json(
        { success: false, error: '결제 승인 파라미터가 올바르지 않습니다.' },
        { status: 400 }
      );
    }

    // 2. 서버측 결제 금액 위변조 검증
    if (amount !== EXPECTED_AMOUNT) {
      return NextResponse.json(
        { success: false, error: '결제 금액이 올바르지 않습니다.' },
        { status: 400 }
      );
    }

    if (!TOSS_SECRET_KEY) {
      return NextResponse.json(
        { success: false, error: '서버에 TOSS_SECRET_KEY 환경변수가 설정되지 않았습니다.' },
        { status: 500 }
      );
    }

    if (!SUPABASE_URL || !SERVICE_KEY) {
      return NextResponse.json(
        { success: false, error: '서버 DB 환경변수가 설정되지 않았습니다.' },
        { status: 500 }
      );
    }

    // 3. 멱등성 체크 (새로고침 등으로 동일 주문 중복 호출 시 기존 결과 반환)
    const existingRes = await fetch(
      `${SUPABASE_URL}/rest/v1/orders?toss_order_id=eq.${encodeURIComponent(orderId)}&user_id=eq.${user.id}&select=*`,
      {
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
        },
        cache: 'no-store',
      }
    );
    if (existingRes.ok) {
      const existingRows = await existingRes.json();
      if (Array.isArray(existingRows) && existingRows.length > 0 && existingRows[0].status === 'completed') {
        const profRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=paid_until`, {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
          cache: 'no-store',
        });
        const profRows = profRes.ok ? await profRes.json() : [];
        return NextResponse.json({
          success: true,
          orderId,
          amount: existingRows[0].amount,
          inviteLink: existingRows[0].invite_link || null,
          paidUntil: profRows?.[0]?.paid_until || null,
          testMode: TOSS_SECRET_KEY.startsWith('test_'),
        });
      }
    }

    // 4. 토스페이먼츠 결제 승인 API 호출 (Basic 인증)
    const encodedAuth = Buffer.from(`${TOSS_SECRET_KEY}:`).toString('base64');
    const tossRes = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${encodedAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paymentKey,
        orderId,
        amount: EXPECTED_AMOUNT,
      }),
    });

    const tossData = await tossRes.json();
    if (!tossRes.ok) {
      return NextResponse.json(
        {
          success: false,
          code: tossData?.code || 'TOSS_CONFIRM_ERROR',
          error: tossData?.message || '토스페이먼츠 결제 승인에 실패했습니다.',
        },
        { status: 400 }
      );
    }

    if (Number(tossData?.totalAmount) !== EXPECTED_AMOUNT || tossData?.orderId !== orderId) {
      return NextResponse.json(
        { success: false, error: '승인된 결제 금액 또는 주문번호가 일치하지 않습니다.' },
        { status: 400 }
      );
    }

    // 5. 기존 paid_until 조회 후 30일 연장 계산
    let baseTimeMs = Date.now();
    const curProfRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=paid_until`, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
      cache: 'no-store',
    });
    if (curProfRes.ok) {
      const curProf = await curProfRes.json();
      if (Array.isArray(curProf) && curProf[0]?.paid_until) {
        const prevMs = new Date(curProf[0].paid_until).getTime();
        if (Number.isFinite(prevMs) && prevMs > baseTimeMs) {
          baseTimeMs = prevMs;
        }
      }
    }
    const newPaidUntil = new Date(baseTimeMs + 30 * 24 * 60 * 60 * 1000).toISOString();

    // 6. 텔레그램 1회용 초대 링크 생성
    const inviteLink = await createOneTimeInviteLink();

    // 7. orders 테이블 저장
    const orderInsertRes = await fetch(`${SUPABASE_URL}/rest/v1/orders`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: user.id,
        toss_payment_key: paymentKey,
        toss_order_id: orderId,
        order_name: tossData.orderName || '딥알고 (DeepAlgo) 30일 멤버십',
        customer_name: user.user_metadata?.full_name || user.email?.split('@')[0] || '회원',
        customer_email: user.email || '',
        amount: EXPECTED_AMOUNT,
        status: 'completed',
        invite_link: inviteLink,
      }),
    });

    if (!orderInsertRes.ok) {
      const errTxt = await orderInsertRes.text();
      console.error('Order insert failed:', errTxt);
      return NextResponse.json(
        { success: false, error: '결제는 승인되었으나 주문 저장에 실패했습니다. 관리자에게 문의해 주세요.' },
        { status: 500 }
      );
    }

    // 8. profiles 정회원(paid) 및 만료일 업데이트
    const profRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}`, {
      method: 'PATCH',
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        tier: 'paid',
        paid_until: newPaidUntil,
      }),
    });

    if (!profRes.ok) {
      const profErrTxt = await profRes.text().catch(() => '');
      console.error('Profile tier update failed:', profRes.status, profErrTxt);
      return NextResponse.json(
        {
          success: false,
          error: '결제는 승인되었으나 멤버십 등급 반영에 일시 오류가 발생했습니다. 잠시 후 새로고침하거나 고객센터로 문의해 주세요.',
        },
        { status: 500 }
      );
    }

    // 9. 관리자 텔레그램 알림
    if (TELEGRAM_BOT_TOKEN && ADMIN_CHAT_ID) {
      const isTest = TOSS_SECRET_KEY.startsWith('test_');
      const kstStr = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
      const adminMsg =
        `💳 <b>[딥알고 토스페이먼츠 결제 승인${isTest ? ' (테스트)' : ''}]</b>\n\n` +
        `👤 <b>이메일:</b> ${escapeHtml(user.email || user.id)}\n` +
        `🧾 <b>주문번호:</b> <code>${escapeHtml(orderId)}</code>\n` +
        `💰 <b>결제금액:</b> ${EXPECTED_AMOUNT.toLocaleString()}원\n` +
        `📅 <b>이용만료:</b> ${new Date(newPaidUntil).toLocaleDateString('ko-KR')}\n` +
        `🔗 <b>1회용 초대링크:</b> ${inviteLink ? '발급 완료' : '미발급 (설정 확인)'}\n` +
        `⏰ <b>승인시각:</b> ${kstStr}`;

      try {
        await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ADMIN_CHAT_ID,
            text: adminMsg,
            parse_mode: 'HTML',
          }),
        });
      } catch (tgErr) {
        console.warn('Admin telegram notify error:', tgErr);
      }
    }

    return NextResponse.json({
      success: true,
      orderId,
      amount: EXPECTED_AMOUNT,
      inviteLink,
      paidUntil: newPaidUntil,
      testMode: TOSS_SECRET_KEY.startsWith('test_'),
    });
  } catch (error: any) {
    console.error('Payment confirm error:', error);
    return NextResponse.json(
      { success: false, error: '결제 승인 처리 중 서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
