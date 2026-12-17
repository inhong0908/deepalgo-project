import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createOneTimeInviteLink } from '@/lib/telegram';
import { checkRateLimit, getClientIp, rateLimitExceededResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

/**
 * 유료 회원 전용 텔레그램 1회용 초대 링크 재발급 엔드포인트.
 */
export async function POST(request: NextRequest) {
  try {
    const ipLimit = checkRateLimit('tg_reissue_ip', getClientIp(request), 10, 60_000);
    if (!ipLimit.allowed) {
      return rateLimitExceededResponse(ipLimit.retryAfterSec);
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json(
        { success: false, error: '로그인 후 이용해 주세요.' },
        { status: 401 }
      );
    }

    const adminEmail = user.email === (process.env.ADMIN_EMAIL || '');
    let isPaid = adminEmail;

    if (!adminEmail && SUPABASE_URL && SERVICE_KEY) {
      const pRes = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=tier,paid_until`,
        {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
          cache: 'no-store',
        }
      );
      if (pRes.ok) {
        const rows = await pRes.json();
        if (Array.isArray(rows) && rows[0]) {
          const tier = String(rows[0].tier || 'free').toLowerCase();
          const paidUntil = rows[0].paid_until ? new Date(rows[0].paid_until).getTime() : null;
          const notExpired = paidUntil === null || paidUntil > Date.now();
          isPaid = ['paid', 'vip', 'member'].includes(tier) && notExpired;
        }
      }
    }

    if (!isPaid) {
      return NextResponse.json(
        { success: false, error: '유료 멤버십 회원만 초대 링크를 발급할 수 있습니다.' },
        { status: 403 }
      );
    }

    const userLimit = checkRateLimit('tg_reissue_user', user.id, 1, 60_000);
    if (!userLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `초대 링크 재발급은 1분에 1회만 가능합니다. (${userLimit.retryAfterSec}초 후 다시 시도해 주세요.)`,
        },
        { status: 429, headers: { 'Retry-After': String(userLimit.retryAfterSec) } }
      );
    }

    const newLink = await createOneTimeInviteLink('DeepAlgo-재발급');
    if (!newLink) {
      return NextResponse.json(
        { success: false, error: '텔레그램 초대 링크 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.' },
        { status: 500 }
      );
    }

    // 최신 완료 주문에 새 초대 링크 기록 업데이트 (있을 경우)
    if (SUPABASE_URL && SERVICE_KEY) {
      try {
        const oRes = await fetch(
          `${SUPABASE_URL}/rest/v1/orders?user_id=eq.${user.id}&status=eq.completed&order=created_at.desc&limit=1&select=toss_order_id`,
          {
            headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
            cache: 'no-store',
          }
        );
        if (oRes.ok) {
          const orders = await oRes.json();
          const latestOrderId = Array.isArray(orders) && orders[0]?.toss_order_id;
          if (latestOrderId) {
            await fetch(
              `${SUPABASE_URL}/rest/v1/orders?toss_order_id=eq.${encodeURIComponent(latestOrderId)}&user_id=eq.${user.id}`,
              {
                method: 'PATCH',
                headers: {
                  apikey: SERVICE_KEY,
                  Authorization: `Bearer ${SERVICE_KEY}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ invite_link: newLink }),
              }
            );
          }
        }
      } catch (e) {
        console.warn('Reissue order update warning:', e);
      }
    }

    return NextResponse.json({ success: true, inviteLink: newLink });
  } catch (err) {
    console.error('Telegram reissue error:', err);
    return NextResponse.json(
      { success: false, error: '초대 링크 재발급 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
