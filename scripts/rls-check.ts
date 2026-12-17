/**
 * Supabase 27단계 RLS 및 권한 검증 스크립트 (scripts/rls-check.ts)
 * 실행: NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/rls-check.ts
 */
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  console.error('필수 환경변수(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)가 없습니다.');
  process.exit(1);
}

async function run() {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const anon = createClient(SUPABASE_URL, ANON_KEY);

  const testEmail = `rls-check-${Date.now()}@example.com`;
  const testPassword = `RlsCheck!${Date.now()}`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: testEmail,
    password: testPassword,
    email_confirm: true,
  });
  if (createErr || !created.user) {
    throw new Error(`임시 무료 계정 생성 실패: ${createErr?.message}`);
  }

  const userId = created.user.id;
  try {
    // 1. anon으로 profiles 조회 -> 차단 확인
    const { data: anonProfiles, error: anonProfErr } = await anon.from('profiles').select('id, email, tier');
    console.log('[1] anon profiles SELECT:', anonProfErr ? `BLOCKED (${anonProfErr.message})` : `rows=${anonProfiles?.length ?? 0}`);

    // 2. 무료 계정 로그인
    const freeClient = createClient(SUPABASE_URL, ANON_KEY);
    const { error: signInErr } = await freeClient.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    if (signInErr) throw signInErr;

    // 3. 무료 계정으로 profiles 전체 조회 -> 본인 1행만 반환 확인
    const { data: myProfiles, error: myProfErr } = await freeClient.from('profiles').select('id, email, tier');
    console.log('[2] free user profiles SELECT:', myProfErr ? myProfErr.message : `rows=${myProfiles?.length} (selfOnly=${myProfiles?.length === 1 && myProfiles[0].id === userId})`);

    // 4. 무료 계정으로 tier='paid' 승격 시도 -> permission denied 확인
    const { error: updateErr } = await freeClient.from('profiles').update({ tier: 'paid' }).eq('id', userId);
    console.log('[3] free user update(tier=paid):', updateErr ? `BLOCKED (${updateErr.message})` : 'FAIL: update succeeded!');

    // 5. 무료 계정으로 algo_signals active 조회 -> 0행 확인
    const { data: activeSignals, error: sigErr } = await freeClient.from('algo_signals').select('id, ticker').eq('status', 'active');
    console.log('[4] free user algo_signals(active) SELECT:', sigErr ? sigErr.message : `rows=${activeSignals?.length ?? 0}`);
  } finally {
    await admin.auth.admin.deleteUser(userId);
    console.log('[Cleanup] 임시 테스트 계정 삭제 완료');
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
