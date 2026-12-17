"""
DeepAlgo (딥알고) Tier 1 단기 과매도 누적 추적 모듈 (engine/dip_tracker.py)
- 기존 S&P 500 스캐너와 동일 일봉/완료장(16:05 ET) 기준 사용
- 포착 종목을 Supabase algo_signals(signal_type='과매도 Tier 1')에 기록하고
  손절(Low <= stop_loss), 목표가 도달(High >= tp1/tp2), D+4 타임스톱을 일봉 기준으로 추적한다.
"""

from datetime import datetime, timezone, timedelta
import pandas as pd
import numpy as np
import yfinance as yf

from scanner import (
    get_sp500_universe,
    get_market_regime,
    get_max_completed_ny_date,
    filter_completed_bars,
    is_ticker_tradable_and_volatile,
    MAX_BAR_STALE_DAYS,
)
from sync_signals import (
    get_active_dip_signals,
    record_new_signals,
    update_signal_tracking,
    close_signal,
    delete_signal,
)

KST = timezone(timedelta(hours=9))


def _calc_rsi(series, period=5):
    delta = series.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False).mean()
    rs = avg_gain / (avg_loss + 1e-9)
    return 100.0 - (100.0 / (1.0 + rs))


def _calc_atr14(high, low, close):
    prev_close = close.shift(1)
    tr1 = high - low
    tr2 = (high - prev_close).abs()
    tr3 = (low - prev_close).abs()
    tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    return tr.rolling(14).mean()


def scan_oversold_tier1_candidates(universe, is_bull=True):
    """
    터틀봇 dip_screener.py와 100% 동일한 Tier 1 과매도 조건으로 후보 스캔.
    """
    tickers = list(universe.keys())
    signals = []
    chunk_size = 50
    max_ny_date = get_max_completed_ny_date()
    min_disparity_pct = -6.0 if is_bull else -8.0

    for i in range(0, len(tickers), chunk_size):
        chunk = tickers[i : i + chunk_size]
        try:
            data = yf.download(
                chunk,
                period="1y",
                interval="1d",
                auto_adjust=True,
                group_by="ticker",
                threads=True,
                progress=False,
            )
        except Exception as e:
            print(f"[DipTracker] 청크 다운로드 예외 ({chunk[:3]}...): {e}")
            continue

        for ticker in chunk:
            try:
                if len(chunk) == 1:
                    df = data.copy()
                elif isinstance(data.columns, pd.MultiIndex):
                    if ticker in data.columns.levels[0]:
                        df = data[ticker].copy()
                    elif ticker in data.columns.levels[1]:
                        df = data.xs(ticker, axis=1, level=1).copy()
                    else:
                        continue
                else:
                    continue

                df = filter_completed_bars(df, max_ny_date)
                if df is None or df.empty:
                    continue

                open_p = df["Open"]
                high = df["High"]
                low = df["Low"]
                close = df["Close"]
                vol = df["Volume"]
                if isinstance(open_p, pd.DataFrame): open_p = open_p.iloc[:, 0]
                if isinstance(high, pd.DataFrame): high = high.iloc[:, 0]
                if isinstance(low, pd.DataFrame): low = low.iloc[:, 0]
                if isinstance(close, pd.DataFrame): close = close.iloc[:, 0]
                if isinstance(vol, pd.DataFrame): vol = vol.iloc[:, 0]

                valid = ~(open_p.isna() | high.isna() | low.isna() | close.isna() | vol.isna())
                open_p, high, low, close, vol = open_p[valid], high[valid], low[valid], close[valid], vol[valid]
                if len(close) < 200:
                    continue

                cur_close = float(close.iloc[-1])
                cur_open = float(open_p.iloc[-1])
                cur_low = float(low.iloc[-1])
                prev_close = float(close.iloc[-2])
                cur_vol = float(vol.iloc[-1])

                ma5 = float(close.rolling(5).mean().iloc[-1])
                ma20 = float(close.rolling(20).mean().iloc[-1])
                ma25 = float(close.rolling(25).mean().iloc[-1])
                ma200 = float(close.rolling(200).mean().iloc[-1])
                std20 = float(close.rolling(20).std().iloc[-1])
                lower_bb = ma20 - 2.0 * std20 if (not np.isnan(std20) and std20 > 0) else ma20 * 0.95

                if cur_close <= ma200:
                    continue

                gap_pct = (cur_open - prev_close) / prev_close if prev_close > 0 else 0.0
                if gap_pct < -0.05:
                    continue

                down_count = 0
                for k in range(1, 10):
                    if close.iloc[-k] < close.iloc[-k - 1]:
                        down_count += 1
                    else:
                        break

                disparity25 = ((cur_close - ma25) / ma25) * 100.0 if ma25 > 0 else 0.0
                cur_rsi5 = float(_calc_rsi(close, 5).iloc[-1])

                if not ((cur_rsi5 <= 25.0 or cur_close <= lower_bb) and down_count >= 2 and disparity25 <= min_disparity_pct):
                    continue

                atr14 = float(_calc_atr14(high, low, close).iloc[-1])
                ok_tradable, _ = is_ticker_tradable_and_volatile(
                    close, cur_close, atr14, cur_vol=cur_vol, ref_trade_date=str(max_ny_date)
                )
                if not ok_tradable:
                    continue

                tp1 = round(max(ma5, cur_close * 1.025), 2)
                sl = round(max(cur_low - 1.0 * atr14, cur_close * 0.945), 2)
                if sl >= cur_close:
                    sl = round(cur_close * 0.945, 2)

                signal_bar_dt = pd.Timestamp(close.index[-1])
                if getattr(signal_bar_dt, "tzinfo", None) is not None:
                    signal_bar_dt = signal_bar_dt.tz_localize(None)
                # 신호 봉(US 거래일) 다음 달력일(KST 기준 진입일)로 기록해 수동/비정규 실행 시 D+1 어긋남 방지
                entry_date_str = (signal_bar_dt.normalize() + timedelta(days=1)).strftime("%Y-%m-%d")

                signals.append({
                    "ticker": ticker,
                    "company_name": universe.get(ticker, ticker),
                    "entry_price": round(cur_close, 2),
                    "stop_loss": sl,
                    "take_profit": tp1,
                    "disparity25": round(disparity25, 2),
                    "rsi5": round(cur_rsi5, 1),
                    "signal_type": "과매도 Tier 1",
                    "entry_date": entry_date_str,
                })
            except Exception:
                continue

    signals.sort(key=lambda x: (x["disparity25"], x["rsi5"]))
    return signals


def evaluate_active_dip_signal(ticker, entry_price, stop_loss, tp1_target, entry_date, max_return_pct=0.0):
    """
    보유 중인 과매도 Tier 1 시그널 일봉 평가:
    - Low <= stop_loss -> 손절 청산
    - High >= tp1_target -> 1차 목표가 익절 청산
    - 진입 후 완료 거래일 >= 4일 -> D+4 타임스톱 종가 청산
    """
    try:
        max_ny_date = get_max_completed_ny_date()
        df = yf.download(ticker, period="1mo", interval="1d", auto_adjust=True, progress=False)
        df = filter_completed_bars(df, max_ny_date)
        if df is None or df.empty:
            return None

        close = df["Close"]
        high = df["High"]
        low = df["Low"]
        open_p = df["Open"]
        if isinstance(close, pd.DataFrame): close = close.iloc[:, 0]
        if isinstance(high, pd.DataFrame): high = high.iloc[:, 0]
        if isinstance(low, pd.DataFrame): low = low.iloc[:, 0]
        if isinstance(open_p, pd.DataFrame): open_p = open_p.iloc[:, 0]

        valid = ~(close.isna() | high.isna() | low.isna() | open_p.isna())
        close, high, low, open_p = close[valid], high[valid], low[valid], open_p[valid]
        if close.empty:
            return None

        idx_norm = pd.to_datetime(close.index)
        if getattr(idx_norm, "tz", None) is not None:
            idx_norm = idx_norm.tz_localize(None)

        last_bar = pd.Timestamp(idx_norm[-1]).normalize()
        last_bar_str = last_bar.strftime("%Y-%m-%d")
        kst_gap_days = (pd.Timestamp(datetime.now(KST).strftime("%Y-%m-%d")).normalize() - last_bar).days
        if len(close) < 3 or kst_gap_days > MAX_BAR_STALE_DAYS:
            return {
                "action": "DELETE_STALE",
                "reason": f"거래정지/데이터 정체 정리 (마지막 봉: {last_bar_str})",
            }

        entry_dt = pd.Timestamp(str(entry_date)[:10]).normalize() if entry_date else last_bar
        # KST 아침 등록(예: 12-09 06:10 KST)은 미국 12-08 마감 이후이므로, 12-09 US 봉부터가 D+1
        since_mask = idx_norm.normalize() >= entry_dt
        days_held = int(since_mask.sum())

        cur_close = round(float(close.iloc[-1]), 2)
        cur_open = round(float(open_p.iloc[-1]), 2)
        cur_high = round(float(high.iloc[-1]), 2)
        cur_low = round(float(low.iloc[-1]), 2)

        cur_ret = round(((cur_close - entry_price) / entry_price) * 100.0, 2) if entry_price > 0 else 0.0
        new_max = max(float(max_return_pct or 0.0), cur_ret)

        if days_held <= 0:
            return {"action": "HOLD", "return_pct": cur_ret, "max_return_pct": new_max}

        if stop_loss and cur_low <= stop_loss:
            fill_p = round(min(cur_open, stop_loss), 2)
            ret_p = round(((fill_p - entry_price) / entry_price) * 100.0, 2) if entry_price > 0 else 0.0
            return {"action": "CLOSE", "exit_price": fill_p, "return_pct": ret_p, "reason": "과매도 손절 체결"}

        if tp1_target and cur_high >= tp1_target:
            fill_p = round(max(cur_open, tp1_target), 2)
            ret_p = round(((fill_p - entry_price) / entry_price) * 100.0, 2) if entry_price > 0 else 0.0
            return {"action": "CLOSE", "exit_price": fill_p, "return_pct": ret_p, "reason": "과매도 1차 목표가 익절"}

        if days_held >= 4:
            return {"action": "CLOSE", "exit_price": cur_close, "return_pct": cur_ret, "reason": "과매도 D+4 타임스톱 청산"}

        return {"action": "HOLD", "return_pct": cur_ret, "max_return_pct": new_max}
    except Exception as e:
        print(f"[DipTracker] {ticker} 평가 오류: {e}")
        return None


def sync_dip_signals(universe=None, is_bull=None):
    """
    기존 active 과매도 시그널 평가/청산 + 신규 Tier 1 상위 3건 등록
    """
    if universe is None:
        universe = get_sp500_universe()
    if is_bull is None:
        is_bull, _, _, _ = get_market_regime()

    active_dip = get_active_dip_signals()
    print(f"⚡ [DipTracker] 현재 DB 활성 과매도 시그널: {len(active_dip)}건")

    for sig in active_dip:
        ticker = sig["ticker"]
        ep = float(sig["entry_price"])
        sl = float(sig["stop_loss"]) if sig.get("stop_loss") else None
        tp = float(sig["take_profit"]) if sig.get("take_profit") else None
        max_ret = float(sig.get("max_return_pct") or 0.0)
        res = evaluate_active_dip_signal(ticker, ep, sl, tp, sig.get("entry_date"), max_ret)
        if not res:
            continue
        if res["action"] == "DELETE_STALE":
            delete_signal(ticker, res.get("reason", "거래정지/데이터 정체 정리"), signal_type_filter="과매도 Tier 1")
        elif res["action"] == "CLOSE":
            close_signal(ticker, res["exit_price"], res["return_pct"], res["reason"], signal_type_filter="과매도 Tier 1")
        else:
            update_signal_tracking(ticker, res["return_pct"], res["max_return_pct"], signal_type_filter="과매도 Tier 1")

    candidates = scan_oversold_tier1_candidates(universe, is_bull=is_bull)
    print(f"⚡ [DipTracker] 오늘 Tier 1 과매도 포착: {len(candidates)}건 (상위 최대 3건 등록)")
    if candidates:
        record_new_signals(candidates[:3])
