// 운영 치명 오류·위조 시도 → 디스코드 #reklue-장애알림.
//
// 바깥 감시(ops-watchdog)는 «사이트가 떠 있는지»만 본다. «돈은 받았는데 권한을 못 줬다»,
// «서명이 틀린 결제 웹훅이 들어왔다», «AI 공급자 키가 거부됐다»는 함수 안에서만 보인다.
//
// 원칙
//  - 절대 던지지 않는다. 3초 안에 못 보내면 버린다 — 알림 때문에 결제 처리가 깨지면 안 된다.
//  - 개인정보(이메일·카드·이름)는 넣지 않는다. 주문·구독 ID, 상태 코드, 오류 문구만.
//  - 같은 key 는 함수 인스턴스마다 10분에 한 번(위조 시도 폭주가 채널을 덮지 않게).
//  - critical 만 @everyone. security(위조 시도)·warning 은 조용히.
//
// 비밀값: DISCORD_ALERT_WEBHOOK (없으면 아무것도 하지 않는다).

export type AlertLevel = 'critical' | 'security' | 'warning'

const STYLE: Record<AlertLevel, { icon: string; color: number; ping: boolean }> = {
  critical: { icon: '🚨', color: 0xe53935, ping: true },
  security: { icon: '🛡️', color: 0x8e24aa, ping: false },
  warning: { icon: '⚠️', color: 0xfb8c00, ping: false },
}

const lastSent = new Map<string, number>()

export function alertBody(level: AlertLevel, title: string, detail: Record<string, unknown>, key: string, now = Date.now()) {
  const s = STYLE[level]
  const description = Object.entries(detail)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `**${k}**: ${String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/\s+/g, ' ').slice(0, 300)}`)
    .join('\n')
  return {
    content: `${s.ping ? '@everyone ' : ''}${s.icon} [Reklue] ${title}`.slice(0, 1900),
    embeds: [{
      title: `${s.icon} ${title}`.slice(0, 250),
      description: description.slice(0, 3500) || '-',
      color: s.color,
      timestamp: new Date(now).toISOString(),
      footer: { text: `edge function · ${key}` },
    }],
    allowed_mentions: { parse: s.ping ? ['everyone'] : [] },
  }
}

export async function opsAlert(
  level: AlertLevel,
  key: string,
  title: string,
  detail: Record<string, unknown> = {},
  { throttleMs = 10 * 60 * 1000 }: { throttleMs?: number } = {},
): Promise<void> {
  try {
    const url = Deno.env.get('DISCORD_ALERT_WEBHOOK')
    if (!url) return
    const now = Date.now()
    const last = lastSent.get(key)
    if (last !== undefined && now - last < throttleMs) return
    lastSent.set(key, now)
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'reklue-edge-alert/1.0' },
      body: JSON.stringify(alertBody(level, title, detail, key, now)),
      signal: AbortSignal.timeout(3000),
    })
  } catch {
    // 알림 실패는 삼킨다 — 호출한 결제·웹훅 처리를 절대 깨지 않는다.
  }
}

// await 할 수 없는 곳(동기 함수)용 — 응답을 돌려준 뒤에도 전송이 끝나도록 EdgeRuntime.waitUntil 에 맡긴다.
export function opsAlertLater(...args: Parameters<typeof opsAlert>): void {
  const pending = opsAlert(...args)
  try {
    ;(globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(pending)
  } catch {
    // waitUntil 이 없으면 그냥 보내는 중인 채로 둔다.
  }
}
