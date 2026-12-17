"""
DeepAlgo (딥알고) 텔레그램 공식 멤버십 채널 발송 모듈 (engine/telegram_sender.py)
- 매일 아침 미국 장 마감 후 정제된 모닝 시그널 리포트 전송
- 신규 포착 1~3위 랭킹, 추세 현황, 원칙 청산 안내
- 표준 라이브러리(urllib) 기반으로 외부 패키지 의존성 없이 100% 무인 작동
"""

import os
import re
import json
import urllib.request
from datetime import datetime, timezone, timedelta

KST = timezone(timedelta(hours=9))

BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
ADMIN_CHAT_ID = os.environ.get("ADMIN_CHAT_ID", "").strip()

def send_telegram_raw(text, target_chat_id=None):
    dest_chat_id = (target_chat_id or CHAT_ID).strip()
    if not BOT_TOKEN or not dest_chat_id:
        print(f"[텔레그램 환경변수 미설정 콘솔 모드 출력]\n{text}")
        return False

    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": dest_chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": False
    }

    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode('utf-8'),
            headers={'Content-Type': 'application/json'},
            method='POST'
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            return resp.status == 200
    except Exception as e:
        plain_text = re.sub(r'<[^>]+>', '', text)
        fallback_payload = {"chat_id": dest_chat_id, "text": plain_text}
        try:
            req_fb = urllib.request.Request(
                url,
                data=json.dumps(fallback_payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'},
                method='POST'
            )
            with urllib.request.urlopen(req_fb, timeout=10) as resp_fb:
                return resp_fb.status == 200
        except Exception as e2:
            print(f"텔레그램 전송 예외 발생: {e2}")
            return False

def send_telegram_chunked(text, max_len=3000):
    if len(text) <= max_len:
        return send_telegram_raw(text)

    chunks = []
    current = ""
    for line in text.split("\n"):
        if len(current) + len(line) + 1 < max_len:
            current += line + "\n"
        else:
            chunks.append(current)
            current = line + "\n"
    if current:
        chunks.append(current)

    success = True
    for c in chunks:
        ok = send_telegram_raw(c)
        if not ok: success = False
    return success

def send_morning_briefing(new_signals, active_updates=None, closed_signals=None, is_bull=True):
    """
    모닝 시그널 통합 브리핑 메시지 조합 및 발송
    - 사설/군더더기 배제, 3초 컷 초간결 포맷
    """
    today_str = datetime.now(KST).strftime('%Y-%m-%d')

    lines = [
        f"🚀 <b>[DeepAlgo] {today_str} 모닝 공식 시그널</b>\n"
    ]

    # 1. 신규 포착 시그널 (1~3위 랭킹)
    if new_signals and len(new_signals) > 0:
        sorted_signals = sorted(
            new_signals,
            key=lambda x: (float(x.get('rs_score', 0) or 0) * 0.5) + (float(x.get('vol_ratio', 1.0) or 1.0) * 5.0),
            reverse=True
        )

        medals = [
            "🥇 <b>1위. {ticker} ({name})</b>",
            "🥈 <b>2위. {ticker} ({name})</b>",
            "🥉 <b>3위. {ticker} ({name})</b>"
        ]
        top3 = sorted_signals[:3]
        others = sorted_signals[3:]

        lines.append("🎯 <b>[오늘의 신규 포착]</b>\n")

        for i, s in enumerate(top3):
            header = medals[i].format(ticker=s['ticker'], name=s['company_name'])
            lines.append(
                f"{header}\n"
                f"• 진입가: <code>${s['entry_price']:.2f}</code> | 손절선: <code>${s['stop_loss']:.2f}</code> (-{s['stop_loss_pct']:.1f}%)\n"
                f"• 거래량: {s['vol_ratio']:.1f}배 | RS: +{s['rs_score']:.1f}%\n"
            )

        if others:
            other_tickers = ", ".join([f"<b>{o['ticker']}</b>" for o in others])
            lines.append(f"📋 <b>기타 포착:</b> {other_tickers}\n")
    else:
        lines.append(
            f"ℹ️ <b>[오늘의 신규 포착]</b>\n"
            f"신규 진입 조건에 부합하는 종목이 없습니다. 현금을 유지합니다.\n"
        )

    # 2. 청산 안내
    if closed_signals and len(closed_signals) > 0:
        lines.append("🚨 <b>[원칙 청산 안내]</b>")
        for cs in closed_signals:
            lines.append(
                f"• <b>{cs['ticker']}</b>: ${cs['exit_price']:.2f} (<b>{cs['return_pct']:+.2f}%</b>) - {cs['reason']}"
            )
        lines.append("")

    # 3. 종목 현황 (수익률 TOP 3만 표시하여 피로도 최소화)
    if active_updates and len(active_updates) > 0:
        lines.append("📈 <b>[종목 현황 (수익률 TOP 3)]</b>")
        sorted_active = sorted(
            active_updates,
            key=lambda x: float(x.get('return_pct', 0) or 0),
            reverse=True
        )
        for au in sorted_active[:3]:
            lines.append(
                f"• <b>{au['ticker']}</b>: ${au['current_price']:.2f} (<b>{au['return_pct']:+.2f}%</b>)"
            )
        lines.append("")

    # 링크
    lines.append(f"🌐 <b>딥알고 공식 홈페이지:</b> https://deepalgo-official.vercel.app")

    full_message = "\n".join(lines)
    return send_telegram_chunked(full_message)


def send_admin_expiry_alert(expired_list, d3_list):
    """
    만료 당일 강등 회원 및 만료 3일 전 회원을 관리자 1:1 텔레그램(ADMIN_CHAT_ID)으로만 전송합니다.
    (공식 VIP 채널 CHAT_ID로는 절대 전송하지 않음)
    """
    if not expired_list and not d3_list:
        print("[관리자 알림] 오늘 만료 및 만료 D-3 회원이 없어 텔레그램 전송을 건너뜁니다.")
        return False

    if not ADMIN_CHAT_ID or ADMIN_CHAT_ID == CHAT_ID:
        print("[관리자 알림 경고] ADMIN_CHAT_ID 미설정 또는 공식 채널 ID와 동일하여 전송을 차단했습니다.")
        return False

    import html as _html
    now_str = datetime.now(KST).strftime("%Y-%m-%d %H:%M KST")
    lines = [
        f"🔔 <b>[딥알고 구독 만료 일일 리포트]</b>",
        f"📅 {now_str}",
        "",
    ]

    if expired_list:
        lines.append(f"⛔ <b>오늘 만료 → 무료(free) 전환 ({len(expired_list)}명)</b>")
        for u in expired_list:
            name = _html.escape(str(u.get("display_name", "")))
            email = _html.escape(str(u.get("email", "")))
            lines.append(f"• {name} ({email}) — 만료일 {u.get('paid_until_kst', '')}")
        lines.append("")

    if d3_list:
        lines.append(f"⏳ <b>만료 3일 전(D-3) 회원 ({len(d3_list)}명)</b>")
        for u in d3_list:
            name = _html.escape(str(u.get("display_name", "")))
            email = _html.escape(str(u.get("email", "")))
            lines.append(f"• {name} ({email}) — 만료일 {u.get('paid_until_kst', '')}")

    return send_telegram_raw("\n".join(lines), target_chat_id=ADMIN_CHAT_ID)
