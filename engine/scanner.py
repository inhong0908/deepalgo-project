"""
DeepAlgo (딥알고) 퀀트 스캐너 엔진 (engine/scanner.py)
- 리처드 데니스의 오리지널 터틀 55일 돌파 + 마크 미너비니 VCP 및 6중 다중 검증 필터
- 개인 봇(turtle_bot.py)과 100% 동일한 6가지 수학적 퀀트 필터 적용:
  1) 55일 신고가 상향 돌파 (Breakout)
  2) 20일 평균 거래량 대비 1.5배 이상 폭발 (Volume Spike)
  3) 50일선 > 200일선 정배열 추세 (Trend Alignment)
  4) 52주 신고가 대비 -15% 이내 주도주 (52-Week High Proximity)
  5) S&P 500 시장 지수 대비 60일 상대강도 플러스 (Relative Strength vs SPY)
  6) 15일 변동성 수축 15% 미만 에너지 응축 (Volatility Contraction Pattern, VCP)
- 개인 계좌 정보 배제, 100% 공개 시장 데이터(Yahoo Finance) 기반 동작
"""

import os
import html
import requests
import pandas as pd
import numpy as np
import yfinance as yf
from bs4 import BeautifulSoup
from datetime import datetime, timezone, timedelta
try:
    from zoneinfo import ZoneInfo
    NY_TZ = ZoneInfo("America/New_York")
except Exception:
    NY_TZ = timezone(timedelta(hours=-5))

KST = timezone(timedelta(hours=9))
MIN_ATR_PCT_FILTER = 0.006   # M&A 가격고정/초저변동성 종목 차단 (ATR >= 주가의 0.6%)
MAX_BAR_STALE_DAYS = 6       # 거래정지/상장폐지 종목 차단 (유효 일봉 경과 상한)
STOP_ATR_MULT = 2.5          # 종가 기준 손절선 배수 (-2.5N)
CHANDELIER_TRIGGER_RET_PCT = 8.0   # 추세 익절 활성화 최소 고점 수익률 (+8.0%)
PROFIT_FLOOR_PCT = 0.01      # 고점 +8% 이후 최소 수익 방어선 (+1.0%)
CHANDELIER_ATR_MULT = 4.0    # 고점 대비 샹들리에 익절 추적폭 (-4.0N)
_LAST_SPY_TRADE_DATE = ""


def get_max_completed_ny_date():
    """
    야후 파이낸스 일봉의 당일 장중 미확정/연장거래 봉을 배제하기 위한
    미국 동부시간 기준 최신 완료 정규장 일자 반환 (16:05 ET 기준).
    """
    now_ny = datetime.now(NY_TZ)
    if (now_ny.hour, now_ny.minute) <= (16, 5):
        return (now_ny - timedelta(days=1)).date()
    return now_ny.date()


def filter_completed_bars(df, max_ny_date=None):
    """
    완료된 정규장 일봉만 남긴다.
    """
    if df is None or df.empty:
        return df
    cutoff = max_ny_date or get_max_completed_ny_date()
    idx = pd.to_datetime(df.index)
    if getattr(idx, 'tz', None) is not None:
        idx = idx.tz_localize(None)
    mask = idx.date <= cutoff
    return df.loc[mask]
import warnings

warnings.filterwarnings('ignore')

# 기본 스캔 유니버스 (Wikipedia 실패 시 폴백)
CORE_UNIVERSE = {
    'NVDA': '엔비디아', 'AAPL': '애플', 'MSFT': '마이크로소프트', 'AMZN': '아마존',
    'GOOGL': '알파벳', 'META': '메타', 'TSLA': '테슬라', 'AVGO': '브로드컴',
    'PLTR': '팔란티어', 'AMD': 'AMD', 'NFLX': '넷플릭스', 'COST': '코스트코',
    'QCOM': '퀄컴', 'ARM': 'ARM', 'MU': '마이크론', 'PANW': '팔로알토',
    'CRWD': '크라우드스트라이크', 'LLY': '일라이릴리', 'JPM': 'JP모건', 'V': '비자',
    'MA': '마스터카드', 'CRM': '세일즈포스', 'WMT': '월마트', 'ORCL': '오라클',
    'GE': 'GE에어로스페이스', 'CAT': '캐터필러', 'NOW': '서비스나우', 'IBM': 'IBM',
    'GS': '골드만삭스', 'UBER': '우버', 'SPOT': '스포티파이', 'COIN': '코인베이스',
    'HOOD': '로빈후드', 'APP': '앱러빈', 'SHOP': '쇼피파이', 'TSM': 'TSMC',
    'ASML': 'ASML', 'ISRG': '인튜이티브서지컬', 'MSTR': '마이크로스트래티지'
}

def get_sp500_universe():
    """
    S&P 500 전 종목(약 503개) 위키피디아에서 실시간 크롤링 (실패 시 CORE_UNIVERSE 폴백)
    """
    url = "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"
    headers = {"User-Agent": "Mozilla/5.0"}
    try:
        resp = requests.get(url, headers=headers, timeout=10)
        soup = BeautifulSoup(resp.text, 'html.parser')
        table = soup.find('table', {'id': 'constituents'})
        sp500_dict = {}
        for row in table.findAll('tr')[1:]:
            cols = row.findAll('td')
            if len(cols) >= 2:
                ticker = cols[0].text.strip().replace('.', '-')
                name = cols[1].text.strip()
                sp500_dict[ticker] = name
        if len(sp500_dict) > 400:
            return sp500_dict
    except Exception as e:
        print(f"[Universe] S&P 500 위키피디아 수집 예외: {e}")
    return CORE_UNIVERSE

def is_us_market_holiday():
    """
    정기 스케줄(schedule) 실행 시 직전 미국 정규장이 휴장일이었는지 판별
    """
    if os.environ.get("GITHUB_EVENT_NAME", "") != "schedule":
        return False
    try:
        spy = yf.download('SPY', period='10d', interval='1d', auto_adjust=True, progress=False)
        if not spy.empty:
            last_trade_date = spy.index[-1].strftime('%Y-%m-%d')
            expected_us_date = (datetime.now(KST) - timedelta(days=1)).strftime('%Y-%m-%d')
            if last_trade_date < expected_us_date:
                print(f"[Holiday] 미국 증시 휴장일 감지 (최근 거래일: {last_trade_date} < 기준일: {expected_us_date})")
                return True
    except Exception:
        pass
    return False

def get_market_regime():
    """
    시장 건전성(Regime) 필터: SPY가 200일 이동평균선 위에 있는지 검증.
    약세장에서는 돌파 신뢰도가 낮아지므로 신호 발생을 보수적으로 제어.
    """
    global _LAST_SPY_TRADE_DATE
    try:
        spy = yf.download('SPY', period='2y', interval='1d', auto_adjust=True, progress=False)
        spy = filter_completed_bars(spy)
        if spy is None or spy.empty or len(spy) < 120:
            return True, 0.0, 0.0, 0.0

        close = spy['Close']
        if isinstance(close, pd.DataFrame):
            close = close.iloc[:, 0]
        close = close.dropna()

        cur_price = float(close.iloc[-1])
        ma200 = float(close.rolling(200, min_periods=120).mean().iloc[-1])
        prev60 = float(close.iloc[-60])
        ret60 = float((cur_price / prev60 - 1.0) * 100.0)
        is_bull = cur_price >= ma200
        _LAST_SPY_TRADE_DATE = pd.Timestamp(close.index[-1]).strftime('%Y-%m-%d')

        return is_bull, cur_price, ma200, ret60
    except Exception as e:
        print(f"[Regime] 시장 분석 예외 발생: {e}")
        return True, 0.0, 0.0, 0.0

def is_ticker_tradable_and_volatile(
    close_series,
    cur_price,
    atr_val,
    cur_vol=1.0,
    ref_trade_date="",
    min_atr_pct=MIN_ATR_PCT_FILTER,
    max_stale_days=MAX_BAR_STALE_DAYS,
):
    """
    상장폐지·거래정지(stale/무거래) 및 M&A 가격고정(초저변동성) 종목 필터링.
    """
    try:
        if cur_price <= 0 or atr_val <= 0 or cur_vol <= 0:
            return False, "ZERO_PRICE_ATR_OR_VOL"
        if np.isnan(cur_price) or np.isnan(atr_val) or np.isnan(cur_vol):
            return False, "NAN_VALUE"
        atr_pct = float(atr_val) / float(cur_price)
        if atr_pct < min_atr_pct:
            return False, f"LOW_ATR_PCT({atr_pct * 100:.2f}%)"
        if close_series is not None and len(close_series) > 0:
            last_bar = pd.Timestamp(close_series.index[-1])
            if last_bar.tzinfo is not None:
                last_bar = last_bar.tz_localize(None)
            last_bar = last_bar.normalize()
            if ref_trade_date:
                ref_dt = pd.Timestamp(ref_trade_date).normalize()
                if (ref_dt - last_bar).days > 2:
                    return False, f"STALE_BAR({last_bar.strftime('%Y-%m-%d')} < {ref_trade_date})"
            else:
                ref_dt = pd.Timestamp(datetime.now(KST).strftime('%Y-%m-%d')).normalize()
                if (ref_dt - last_bar).days > max_stale_days:
                    return False, f"STALE_BAR({last_bar.strftime('%Y-%m-%d')})"
    except Exception:
        return True, "OK"
    return True, "OK"

def scan_55day_breakouts(universe=None):
    """
    터틀 6중 필터 전수 스캔 (개인 봇 turtle_bot.py와 100% 동일 로직):
    1. 55일 신고가 상향 돌파 (cur_price > high_55)
    2. 20일 평균 거래량의 1.5배 이상 폭발 (Volume Spike)
    3. 정배열 추세 (cur_price > ma50 and ma50 > ma200)
    4. 52주 신고가 대비 -15% 이내 근접 (High 52w Proximity)
    5. SPY 60일 벤치마크 대비 초과 수익 (Relative Strength > 0)
    6. 직전 15일 박스권 변동폭 15% 미만 (VCP 에너지 응축)
    """
    if universe is None:
        universe = get_sp500_universe()

    is_bull, cur_spy, ma200, bmk_ret = get_market_regime()
    print(f"[DeepAlgo 6-Filter Scanner] S&P500 200일선 상태: {'상승장(Bull)' if is_bull else '경계장(Caution)'} (SPY: ${cur_spy:.2f} / MA200: ${ma200:.2f} / SPY 60일 수익률: {bmk_ret:+.2f}%)")

    tickers = list(universe.keys())
    breakouts = []
    chunk_size = 50
    max_ny_date = get_max_completed_ny_date()

    for i in range(0, len(tickers), chunk_size):
        chunk = tickers[i : i + chunk_size]
        try:
            data = yf.download(chunk, period="2y", interval="1d", auto_adjust=True, group_by="ticker", threads=True, progress=False)
        except Exception as e:
            print(f"[Download Error] 청크 다운로드 실패 ({chunk[:3]}...): {e}")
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

                close = df['Close']
                high = df['High']
                low = df['Low']
                vol = df['Volume']
                if isinstance(close, pd.DataFrame): close = close.iloc[:, 0]
                if isinstance(high, pd.DataFrame): high = high.iloc[:, 0]
                if isinstance(low, pd.DataFrame): low = low.iloc[:, 0]
                if isinstance(vol, pd.DataFrame): vol = vol.iloc[:, 0]

                valid_mask = ~(close.isna() | high.isna() | low.isna() | vol.isna())
                close, high, low, vol = close[valid_mask], high[valid_mask], low[valid_mask], vol[valid_mask]
                if len(close) < 120:
                    continue

                cur_price = float(close.iloc[-1])
                high_55 = float(high.iloc[-56:-1].max())
                low_20 = float(low.iloc[-21:-1].min())
                vol_ma20 = float(vol.iloc[-21:-1].mean())
                cur_vol = float(vol.iloc[-1])
                ma50 = float(close.rolling(50).mean().iloc[-1])
                ma200 = float(close.rolling(200, min_periods=120).mean().iloc[-1])
                high_52w = float(high.rolling(250, min_periods=120).max().iloc[-1])

                prev_60 = float(close.iloc[-60])
                rs_score = float((cur_price / prev_60 - 1.0) * 100.0) - bmk_ret

                # ATR (Average True Range) 계산 (지수이동평균 20일)
                tr1 = (high - low).abs()
                tr2 = (high - close.shift(1)).abs()
                tr3 = (low - close.shift(1)).abs()
                tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
                atr = float(tr.ewm(alpha=1/20, adjust=False).mean().iloc[-1])

                # 6대 원칙 퀀트 조건 검증
                cond_breakout = cur_price > high_55
                cond_volume = cur_vol > (vol_ma20 * 1.5)
                cond_trend = (cur_price > ma50) and (ma50 > ma200)
                cond_52w = cur_price > (high_52w * 0.85)
                cond_rs = rs_score > 0
                r15_high = float(high.iloc[-16:-1].max())
                r15_low = float(low.iloc[-16:-1].min())
                cond_vcp = ((r15_high - r15_low) / r15_low) < 0.15
                cond_tradable, _ = is_ticker_tradable_and_volatile(
                    close, cur_price, atr, cur_vol=cur_vol, ref_trade_date=_LAST_SPY_TRADE_DATE
                )

                # 전수 조건(6중 + 거래정지/M&A 방어) 일치 시에만 엄격 포착
                if cond_breakout and cond_volume and cond_trend and cond_52w and cond_rs and cond_vcp and cond_tradable:
                    clean_name = html.escape(str(universe.get(ticker, ticker)))
                    stop_loss = round(cur_price - (STOP_ATR_MULT * atr), 2)
                    stop_loss_pct = round(((cur_price - stop_loss) / cur_price) * 100.0, 2)
                    vol_ratio = round(cur_vol / vol_ma20, 2) if vol_ma20 > 0 else 1.0

                    breakouts.append({
                        'ticker': ticker,
                        'company_name': clean_name,
                        'entry_price': round(cur_price, 2),
                        'breakout_level': round(high_55, 2),
                        'low_20_exit': round(low_20, 2),
                        'atr': round(atr, 2),
                        'stop_loss': stop_loss,
                        'stop_loss_pct': stop_loss_pct,
                        'vol_ratio': vol_ratio,
                        'rs_score': round(rs_score, 1),
                        'signal_type': '딥알고 주도주 돌파',
                        'entry_date': datetime.now(KST).strftime('%Y-%m-%d')
                    })
                    print(f"🔥 [6중 필터 완승 포착!] {ticker} ({clean_name}): ${cur_price:.2f} (돌파레벨: ${high_55:.2f}, 손절: ${stop_loss:.2f}, 거래량: {vol_ratio}x, RS: +{rs_score:.1f}%)")
            except Exception:
                continue

    return breakouts, is_bull

def evaluate_active_signal(ticker, entry_price, stop_loss, max_return_pct=0.0, entry_date=None):
    """
    현재 보유 중인 시그널의 익절/손절 상태 및 실시간 수익률 추적 (터틀봇 동일 원칙)
    - 거래정지/상장폐지 등 데이터 정체 종목은 DELETE_STALE 반환
    - -2.5N 종가 손절선 이탈 시 STOP_LOSS
    - +8% 도달 후 고점 대비 -4.0N 샹들리에 익절선 또는 +1% 수익 보호선 도달 시 TAKE_PROFIT
    """
    try:
        max_ny_date = get_max_completed_ny_date()
        df = yf.download(ticker, period='6mo', interval='1d', auto_adjust=True, progress=False)
        df = filter_completed_bars(df, max_ny_date)
        if df is None or df.empty:
            return None

        close = df['Close']
        high = df['High']
        low = df['Low']
        if isinstance(close, pd.DataFrame): close = close.iloc[:, 0]
        if isinstance(high, pd.DataFrame): high = high.iloc[:, 0]
        if isinstance(low, pd.DataFrame): low = low.iloc[:, 0]
        valid = ~(close.isna() | high.isna() | low.isna())
        close, high, low = close[valid], high[valid], low[valid]
        if close.empty:
            return None

        last_bar = pd.Timestamp(close.index[-1])
        if last_bar.tzinfo is not None:
            last_bar = last_bar.tz_localize(None)
        last_bar = last_bar.normalize()
        last_bar_str = last_bar.strftime('%Y-%m-%d')

        kst_gap_days = (pd.Timestamp(datetime.now(KST).strftime('%Y-%m-%d')).normalize() - last_bar).days
        spy_gap_days = (
            (pd.Timestamp(_LAST_SPY_TRADE_DATE).normalize() - last_bar).days
            if _LAST_SPY_TRADE_DATE else 0
        )
        if len(close) < 5 or spy_gap_days > 2 or kst_gap_days > MAX_BAR_STALE_DAYS:
            print(f"[{ticker}] 거래정지/데이터 정체 감지 (마지막 봉: {last_bar_str}, 봉수: {len(close)}) - 비활성 정리")
            return {
                'action': 'DELETE_STALE',
                'ticker': ticker,
                'reason': f'거래정지/데이터 정체 정리 (마지막 봉: {last_bar_str})'
            }

        cur_price = round(float(close.iloc[-1]), 2)

        # 20일 지수이동평균 ATR 계산
        tr1 = (high - low).abs()
        tr2 = (high - close.shift(1)).abs()
        tr3 = (low - close.shift(1)).abs()
        tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
        atr_val = float(tr.ewm(alpha=1/20, adjust=False).mean().iloc[-1])

        # 진입 이후 최고가(샹들리에 기준) 및 최고 종가(수익 +8% 활성화 기준) 산출
        db_peak = entry_price * (1.0 + max(0.0, float(max_return_pct or 0.0)) / 100.0)
        bar_high_peak = cur_price
        bar_close_peak = cur_price
        if entry_date:
            try:
                entry_dt = pd.Timestamp(str(entry_date)[:10]).normalize()
                idx_norm = pd.to_datetime(high.index)
                if getattr(idx_norm, 'tz', None) is not None:
                    idx_norm = idx_norm.tz_localize(None)
                since_mask = idx_norm.normalize() >= entry_dt
                if since_mask.any():
                    bar_high_peak = max(bar_high_peak, float(high[since_mask].max()))
                    bar_close_peak = max(bar_close_peak, float(close[since_mask].max()))
            except Exception:
                pass

        highest_high = max(entry_price, cur_price, db_peak, bar_high_peak)
        highest_close = max(entry_price, cur_price, db_peak, bar_close_peak)
        peak_close_return_pct = round(((highest_close - entry_price) / entry_price) * 100.0, 2) if entry_price > 0 else 0.0
        cur_return_pct = round(((cur_price - entry_price) / entry_price) * 100.0, 2) if entry_price > 0 else 0.0
        new_max_return = max(float(max_return_pct or 0.0), peak_close_return_pct)

        effective_init_stop = round(float(stop_loss), 2) if (stop_loss and float(stop_loss) > 0) else (
            round(entry_price - (STOP_ATR_MULT * atr_val), 2) if atr_val > 0 else round(entry_price * 0.90, 2)
        )

        # 1. 원칙 리스크 종가 손절 체크 (-2.5N)
        if cur_price <= effective_init_stop:
            return {
                'action': 'STOP_LOSS',
                'ticker': ticker,
                'exit_price': cur_price,
                'return_pct': cur_return_pct,
                'reason': f'종가 손절선 이탈 (${effective_init_stop:.2f})'
            }

        # 2. 종가 +8% 도달 후 고점 대비 -4.0N 샹들리에 & +1% 수익 보호선 체크
        chandelier_armed = peak_close_return_pct >= CHANDELIER_TRIGGER_RET_PCT
        chandelier_exit = round(highest_high - (CHANDELIER_ATR_MULT * atr_val), 2) if atr_val > 0 else round(entry_price * 0.90, 2)
        profit_floor_stop = round(entry_price * (1.0 + PROFIT_FLOOR_PCT), 2)
        effective_floor = max(effective_init_stop, profit_floor_stop)

        if chandelier_armed and cur_return_pct > 0 and chandelier_exit > entry_price and cur_price <= chandelier_exit:
            return {
                'action': 'TAKE_PROFIT',
                'ticker': ticker,
                'exit_price': cur_price,
                'return_pct': cur_return_pct,
                'reason': f'샹들리에 -{CHANDELIER_ATR_MULT:.1f}N 익절 (${chandelier_exit:.2f} 이탈)'
            }
        if chandelier_armed and cur_price <= effective_floor:
            return {
                'action': 'TAKE_PROFIT',
                'ticker': ticker,
                'exit_price': cur_price,
                'return_pct': cur_return_pct,
                'reason': f'수익 확정 익절 (${effective_floor:.2f} 도달)'
            }

        # 3. 홀딩 유지
        return {
            'action': 'HOLD',
            'ticker': ticker,
            'current_price': cur_price,
            'return_pct': cur_return_pct,
            'max_return_pct': new_max_return
        }
    except Exception as e:
        print(f"[{ticker}] 상태 평가 오류: {e}")
        return None
