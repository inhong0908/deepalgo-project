-- =====================================================================
-- DeepAlgo DB 보안 패치 (RLS/컬럼 권한) + 토스페이먼츠 주문(orders) 테이블
-- Supabase Dashboard -> SQL Editor 에서 1회 실행해 주세요.
-- =====================================================================

-- 1. profiles 테이블에 만료일 컬럼 추가
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS paid_until TIMESTAMPTZ;

-- 2. profiles RLS 및 컬럼 수정 권한 제한 (본인만 조회, display_name만 수정 가능)
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

REVOKE ALL ON public.profiles FROM anon;
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT SELECT, UPDATE (display_name) ON public.profiles TO authenticated;

-- 3. handle_new_user 트리거 search_path 보안 보강
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- 4. 유료 구독 유효 여부 판별 함수 (RLS용)
CREATE OR REPLACE FUNCTION public.is_paid_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.tier IN ('paid', 'vip', 'member')
      AND (p.paid_until IS NULL OR p.paid_until > NOW())
  );
$$;

-- 5. algo_signals SELECT 분리 (무료/비로그인: closed만, 유료 회원: 전체)
DROP POLICY IF EXISTS "Signals are viewable by everyone" ON public.algo_signals;
DROP POLICY IF EXISTS "Closed signals are public" ON public.algo_signals;
DROP POLICY IF EXISTS "Paid members view all signals" ON public.algo_signals;

ALTER TABLE public.algo_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Closed signals are public"
  ON public.algo_signals FOR SELECT
  USING (status = 'closed');

CREATE POLICY "Paid members view all signals"
  ON public.algo_signals FOR SELECT
  USING (public.is_paid_member());

REVOKE ALL ON public.algo_signals FROM anon, authenticated;
GRANT SELECT ON public.algo_signals TO anon, authenticated;

-- 6. 토스페이먼츠 결제 주문(orders) 테이블 생성
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    toss_payment_key TEXT UNIQUE NOT NULL,
    toss_order_id TEXT UNIQUE NOT NULL,
    order_name TEXT NOT NULL DEFAULT '딥알고 (DeepAlgo) 30일 멤버십',
    customer_name TEXT,
    customer_email TEXT,
    amount INT4 NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'cancelled')),
    invite_link TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own orders" ON public.orders;
CREATE POLICY "Users can view own orders"
  ON public.orders FOR SELECT
  USING (auth.uid() = user_id);

REVOKE ALL ON public.orders FROM anon, authenticated;
GRANT SELECT ON public.orders TO authenticated;

-- user_portfolios 명시적 GRANT 보장
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_portfolios TO authenticated;
