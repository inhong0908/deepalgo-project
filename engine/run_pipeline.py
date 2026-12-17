"""
DeepAlgo (딥알고) 올인원 무인 파이프라인 마스터 실행기 (engine/run_pipeline.py)
- 매일 아침 미국장 마감 직후(KST 06:10) GitHub Actions에 의해 자동 실행
- 1. 시장 상태 및 55일 신고가 돌파 종목 자동 스캔
- 2. 기존 보유 시그널의 익절/손절 상태 및 수익률 자동 추적
- 3. Supabase DB와 텔레그램 공식 멤버십 채널에 100% 동시 동기화
"""

import sys
from datetime import datetime, timezone, timedelta

KST = timezone(timedelta(hours=9))
from scanner import scan_55day_breakouts, evaluate_active_signal, get_market_regime, is_us_market_holiday, get_sp500_universe
from sync_signals import (
    get_active_signals,
    record_new_signals,
    update_signal_tracking,
    close_signal,
    delete_signal,
    process_subscription_expirations,
)
from dip_tracker import sync_dip_signals
from telegram_sender import send_morning_briefing, send_admin_expiry_alert

def _run_subscription_expiry():
    print("\n🔒 [6단계] 구독 만료 회원 점검 및 관리자 알림 처리 중...")
    try:
        summary = process_subscription_expirations()
        send_admin_expiry_alert(summary["expired"], summary["expiring_d3"])
        print(
            f"✅ 구독 만료 처리 완료 — 조회 {summary['checked']}명 / "
            f"만료 강등 {summary['downgraded_count']}건 / D-3 알림 {len(summary['expiring_d3'])}건"
        )
    except Exception as e:
        print(f"⚠️ 구독 만료 처리 중 예외 발생: {e}")

def run():
    print(f"\n=======================================================")
    print(f"🚀 [DeepAlgo] 모닝 파이프라인 가동 시작: {datetime.now(KST).strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"=======================================================\n")

    if is_us_market_holiday():
        print("⏸️ 직전 미국 정규장 휴장일(Holiday)이므로 중복 시그널 발송을 건너뜁니다.")
        _run_subscription_expiry()
        return

    # 1. 시장 건전성 확인
    is_bull, cur_spy, ma200, ret60 = get_market_regime()

    # 2. 기존 active 시그널 관리 (수익률 추적 & 청산 감지)
    active_signals = get_active_signals()
    print(f"📋 현재 DB 활성 시그널: {len(active_signals)}개 종목")

    active_updates = []
    closed_signals = []

    for sig in active_signals:
        ticker = sig['ticker']
        entry_price = float(sig['entry_price'])
        stop_loss = float(sig['stop_loss']) if sig.get('stop_loss') else None
        max_ret = float(sig.get('max_return_pct') or 0.0)

        entry_date = sig.get('entry_date')
        eval_res = evaluate_active_signal(ticker, entry_price, stop_loss, max_ret, entry_date=entry_date)
        if not eval_res:
            continue

        action = eval_res['action']
        if action == 'DELETE_STALE':
            delete_signal(ticker, eval_res.get('reason', '거래정지/데이터 정체 정리'))
        elif action == 'STOP_LOSS':
            close_signal(ticker, eval_res['exit_price'], eval_res['return_pct'], eval_res['reason'])
            closed_signals.append(eval_res)
        elif action == 'TAKE_PROFIT':
            close_signal(ticker, eval_res['exit_price'], eval_res['return_pct'], eval_res['reason'])
            closed_signals.append(eval_res)
        elif action == 'HOLD':
            update_signal_tracking(ticker, eval_res['return_pct'], eval_res['max_return_pct'])
            active_updates.append(eval_res)

    # 3. 신규 55일 돌파 종목 스캔
    print("\n🔍 S&P 500 주도주 55일 신고가 돌파 스캔 시작...")
    universe = get_sp500_universe()
    new_candidates, _ = scan_55day_breakouts(universe=universe)
    print(f"🎯 오늘자 신규 돌파 종목: {len(new_candidates)}개 발견")

    # 3-B. Tier 1 단기 과매도 누적 추적 동기화 (실패 시에도 메인 파이프라인 계속 진행)
    try:
        sync_dip_signals(universe=universe, is_bull=is_bull)
    except Exception as e:
        print(f"⚠️ [DipTracker] 과매도 추적 동기화 예외 (메인 파이프라인 계속): {e}")

    # 4. Supabase DB에 신규 종목 자동 등록
    registered_signals = []
    if new_candidates:
        new_candidates = sorted(
            new_candidates,
            key=lambda x: (float(x.get('rs_score', 0) or 0) * 0.5) + (float(x.get('vol_ratio', 1.0) or 1.0) * 5.0),
            reverse=True,
        )
        registered_signals = record_new_signals(new_candidates)

    # 5. 텔레그램 공식 멤버십 채널 종합 브리핑 자동 발송
    print("\n📬 텔레그램 공식 멤버십 채널 모닝 브리핑 전송 중...")
    send_morning_briefing(
        new_signals=new_candidates,
        active_updates=active_updates,
        closed_signals=closed_signals,
        is_bull=is_bull
    )

    # 6. 구독 만료 처리 (paid_until < now() -> free 전환 + D-3/당일 관리자 알림)
    _run_subscription_expiry()

    print("\n=======================================================")
    print("✅ [DeepAlgo] 오늘자 공식 파이프라인 무인 실행 완료!")
    print("=======================================================\n")

if __name__ == '__main__':
    run()
