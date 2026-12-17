"""
DeepAlgo (딥알고) Supabase 클라우드 동기화 모듈 (engine/sync_signals.py)
- 포착된 시그널을 Supabase algo_signals 테이블에 자동 등록
- 보유 종목의 실시간 수익률 및 익절/손절 청산 상태 갱신
- 표준 REST API(urllib) 기반으로 외부 라이브러리 충돌 없이 100% 안정 동작
"""

import os
import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

KST = timezone(timedelta(hours=9))
OVERSOLD_ENC = urllib.parse.quote("과매도")

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip('/')
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()

def _api_request(endpoint, method='GET', data=None):
    if not SUPABASE_URL or not SERVICE_KEY:
        print("[Supabase] 환경변수(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) 미설정. 콘솔 모드로 전환.")
        return None

    url = f"{SUPABASE_URL}/rest/v1/{endpoint}"
    headers = {
        'apikey': SERVICE_KEY,
        'Authorization': f'Bearer {SERVICE_KEY}',
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
    }

    body = json.dumps(data).encode('utf-8') if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            content = resp.read().decode('utf-8')
            return json.loads(content) if content else {}
    except Exception as e:
        print(f"[Supabase API Error] {method} {endpoint}: {e}")
        return None

def get_active_signals():
    """
    현재 DB에 'active'(보유 중) 상태인 주도주 돌파 공식 시그널 목록 조회
    """
    res = _api_request(f"algo_signals?status=eq.active&signal_type=not.ilike.*{OVERSOLD_ENC}*&select=*")
    return res if isinstance(res, list) else []

def get_active_dip_signals():
    """
    현재 DB에 'active' 상태인 과매도 Tier 1 시그널 목록 조회
    """
    res = _api_request(f"algo_signals?status=eq.active&signal_type=ilike.*{OVERSOLD_ENC}*&select=*")
    return res if isinstance(res, list) else []

def record_new_signals(new_signals):
    """
    스캐너가 포착한 신규 종목들을 DB에 자동 등록
    """
    if not new_signals:
        return []

    registered = []
    existing_active = _api_request("algo_signals?status=eq.active&select=ticker,signal_type") or []
    active_keys = {(s['ticker'], 'dip' if '과매도' in str(s.get('signal_type', '')) else 'breakout') for s in existing_active if isinstance(s, dict)}

    for s in new_signals:
        sig_type = s.get('signal_type', '딥알고 주도주 돌파')
        bucket = 'dip' if '과매도' in str(sig_type) else 'breakout'
        if (s['ticker'], bucket) in active_keys:
            print(f"[Skip] {s['ticker']} ({sig_type}) 이미 활성 시그널로 등록되어 있음.")
            continue

        payload = {
            'ticker': s['ticker'],
            'company_name': s.get('company_name', s['ticker']),
            'entry_date': s.get('entry_date', datetime.now(KST).strftime('%Y-%m-%d')),
            'entry_price': s['entry_price'],
            'status': 'active',
            'signal_type': sig_type,
            'stop_loss': s.get('stop_loss'),
            'take_profit': s.get('take_profit'),
            'max_return_pct': 0.0,
            'return_pct': 0.0
        }

        res = _api_request("algo_signals", method='POST', data=payload)
        if res:
            print(f"✅ [Supabase 등록 성공] {s['ticker']} (진입가: ${s['entry_price']:.2f})")
            registered.append(s)

    return registered

def update_signal_tracking(ticker, current_return_pct, max_return_pct, signal_type_filter=None):
    """
    보유 중인 종목의 실시간 수익률 및 최고 수익률 갱신
    """
    payload = {
        'return_pct': current_return_pct,
        'max_return_pct': max_return_pct
    }
    type_q = f"&signal_type=eq.{urllib.parse.quote(str(signal_type_filter))}" if signal_type_filter else f"&signal_type=not.ilike.*{OVERSOLD_ENC}*"
    return _api_request(f"algo_signals?ticker=eq.{urllib.parse.quote(str(ticker))}&status=eq.active{type_q}", method='PATCH', data=payload)

def close_signal(ticker, exit_price, return_pct, exit_reason, signal_type_filter=None):
    """
    손절선 터치 또는 익절 청산 완료 시 closed 상태로 전환
    """
    today_str = datetime.now(KST).strftime('%Y-%m-%d')
    payload = {
        'status': 'closed',
        'exit_date': today_str,
        'exit_price': exit_price,
        'return_pct': return_pct
    }
    type_q = f"&signal_type=eq.{urllib.parse.quote(str(signal_type_filter))}" if signal_type_filter else f"&signal_type=not.ilike.*{OVERSOLD_ENC}*"
    res = _api_request(f"algo_signals?ticker=eq.{urllib.parse.quote(str(ticker))}&status=eq.active{type_q}", method='PATCH', data=payload)
    print(f"🔒 [시그널 청산 완료] {ticker}: ${exit_price:.2f} ({return_pct:+.2f}%) - {exit_reason}")
    return res

def delete_signal(ticker, reason="거래정지/데이터 정체 정리", signal_type_filter=None):
    """
    상장폐지·데이터 정체 등으로 추적 불가능한 active 시그널을 통계 오염 없이 삭제
    """
    type_q = f"&signal_type=eq.{urllib.parse.quote(str(signal_type_filter))}" if signal_type_filter else f"&signal_type=not.ilike.*{OVERSOLD_ENC}*"
    res = _api_request(f"algo_signals?ticker=eq.{urllib.parse.quote(str(ticker))}&status=eq.active{type_q}", method='DELETE')
    print(f"🧹 [비활성 시그널 정리] {ticker}: active 삭제 완료 ({reason})")
    return res


def process_subscription_expirations(now_utc=None):
    """
    만료된 구독 회원(paid_until < now())을 free로 강등하고,
    오늘 만료된 회원 목록 및 만료 3일 전(D-3) 회원 목록을 반환합니다.
    """
    cur_utc = now_utc or datetime.now(timezone.utc)
    cur_kst_date = cur_utc.astimezone(KST).date()

    rows = _api_request(
        "profiles?tier=in.(paid,vip,member)&paid_until=not.is.null&select=id,email,display_name,tier,paid_until"
    )
    if not isinstance(rows, list):
        print("[구독 만료 점검] 조회 스킵 또는 응답 없음 (환경변수/DB 확인 필요)")
        return {"checked": 0, "expired": [], "expiring_d3": [], "downgraded_count": 0}

    expired_list = []
    d3_list = []
    downgraded_count = 0

    for row in rows:
        uid = row.get("id")
        raw_until = row.get("paid_until")
        if not uid or not raw_until:
            continue

        try:
            paid_dt = datetime.fromisoformat(str(raw_until).replace("Z", "+00:00"))
            if paid_dt.tzinfo is None:
                paid_dt = paid_dt.replace(tzinfo=timezone.utc)
        except Exception as e:
            print(f"[구독 만료 점검] 날짜 파싱 실패 ({uid}): {raw_until} ({e})")
            continue

        paid_kst = paid_dt.astimezone(KST)
        info = {
            "id": uid,
            "email": row.get("email") or "",
            "display_name": row.get("display_name") or row.get("email") or uid[:8],
            "paid_until_kst": paid_kst.strftime("%Y-%m-%d %H:%M"),
        }

        if paid_dt < cur_utc:
            patch_res = _api_request(f"profiles?id=eq.{uid}", method="PATCH", data={"tier": "free"})
            if patch_res is not None:
                downgraded_count += 1
            expired_list.append(info)
        elif (paid_kst.date() - cur_kst_date).days == 3:
            d3_list.append(info)

    print(
        f"[구독 만료 점검] 유료(만료일 설정)={len(rows)}명 | "
        f"만료 강등={downgraded_count}건 | 만료 D-3={len(d3_list)}건"
    )
    return {
        "checked": len(rows),
        "expired": expired_list,
        "expiring_d3": d3_list,
        "downgraded_count": downgraded_count,
    }
