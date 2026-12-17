const TELEGRAM_BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

/**
 * 24시간 유효 · 1회 입장 전용 딥알고 공식 텔레그램 초대 링크 생성.
 */
export async function createOneTimeInviteLink(labelPrefix = 'DeepAlgo-1회용'): Promise<string | null> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return null;
  try {
    const expireUnix = Math.floor(Date.now() / 1000) + 86400; // 24시간 유효
    const res = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/createChatInviteLink`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          name: `${labelPrefix}-${new Date().toISOString().slice(0, 10)}`,
          member_limit: 1,
          expire_date: expireUnix,
        }),
      }
    );
    const data = await res.json();
    if (data?.ok && data?.result?.invite_link) {
      return data.result.invite_link as string;
    }
    console.warn('createChatInviteLink failed:', data);
  } catch (err) {
    console.error('createChatInviteLink error:', err);
  }
  return null;
}
