import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export async function GET() {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json({ loggedIn: false, isPaid: false, paidUntil: null, inviteLink: null });
    }

    const adminEmail = user.email === (process.env.ADMIN_EMAIL || '');
    let tier = adminEmail ? 'paid' : 'free';
    let paidUntil: string | null = null;
    let inviteLink: string | null = null;

    if (SUPABASE_URL && SERVICE_KEY) {
      const pRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=tier,paid_until`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
        cache: 'no-store',
      });
      if (pRes.ok) {
        const rows = await pRes.json();
        if (Array.isArray(rows) && rows[0]) {
          tier = adminEmail ? 'paid' : rows[0].tier || 'free';
          paidUntil = rows[0].paid_until || null;
        }
      }

      const oRes = await fetch(
        `${SUPABASE_URL}/rest/v1/orders?user_id=eq.${user.id}&status=eq.completed&order=created_at.desc&limit=1&select=invite_link,toss_order_id`,
        {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
          cache: 'no-store',
        }
      );
      if (oRes.ok) {
        const orders = await oRes.json();
        if (Array.isArray(orders) && orders[0]?.invite_link) {
          inviteLink = orders[0].invite_link;
        }
      }
    }

    const notExpired = !paidUntil || new Date(paidUntil).getTime() > Date.now();
    const isPaid = adminEmail || (['paid', 'vip', 'member'].includes(tier) && notExpired);

    return NextResponse.json({
      loggedIn: true,
      isPaid,
      tier,
      paidUntil,
      inviteLink,
    });
  } catch (err) {
    console.error('Payment status error:', err);
    return NextResponse.json({ loggedIn: false, isPaid: false, paidUntil: null, inviteLink: null });
  }
}
