-- =====================================================================
-- DeepAlgo 유저별 일일 자산 스냅샷 (user_equity_snapshots) + RLS
-- Supabase Dashboard -> SQL Editor 에서 1회 실행해 주세요.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.user_equity_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    snapshot_date DATE NOT NULL,
    total_equity_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
    invested_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
    pnl_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
    pnl_pct NUMERIC(8, 2) NOT NULL DEFAULT 0,
    usd_krw_rate NUMERIC(10, 2) NOT NULL DEFAULT 1340,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, snapshot_date)
);

ALTER TABLE public.user_equity_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own equity snapshots" ON public.user_equity_snapshots;
CREATE POLICY "Users can view own equity snapshots"
  ON public.user_equity_snapshots FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own equity snapshots" ON public.user_equity_snapshots;
CREATE POLICY "Users can insert own equity snapshots"
  ON public.user_equity_snapshots FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own equity snapshots" ON public.user_equity_snapshots;
CREATE POLICY "Users can update own equity snapshots"
  ON public.user_equity_snapshots FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own equity snapshots" ON public.user_equity_snapshots;
CREATE POLICY "Users can delete own equity snapshots"
  ON public.user_equity_snapshots FOR DELETE
  USING (auth.uid() = user_id);

REVOKE ALL ON public.user_equity_snapshots FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_equity_snapshots TO authenticated;
