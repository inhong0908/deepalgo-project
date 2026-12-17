import { NextResponse } from 'next/server';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export async function GET() {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return NextResponse.json({ count: 0 });
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/algo_signals?status=eq.active&signal_type=not.ilike.*${encodeURIComponent('과매도')}*&select=id`, {
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
      },
      next: { revalidate: 60 },
    });
    if (!res.ok) {
      return NextResponse.json({ count: 0 });
    }
    const rows = await res.json();
    return NextResponse.json(
      { count: Array.isArray(rows) ? rows.length : 0 },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } }
    );
  } catch {
    return NextResponse.json({ count: 0 });
  }
}
