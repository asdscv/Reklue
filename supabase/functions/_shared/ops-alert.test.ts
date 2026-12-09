// deno test supabase/functions/_shared/ops-alert.test.ts --allow-env
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { alertBody, opsAlert } from './ops-alert.ts'

Deno.test('critical 만 @everyone, 위조 시도·경고는 조용히', () => {
  const c = alertBody('critical', '결제 실패', { 주문: 'o1' }, 'k')
  assert(c.content.startsWith('@everyone'))
  assertEquals(c.allowed_mentions.parse, ['everyone'])
  const s = alertBody('security', '위조 웹훅', {}, 'k')
  assert(!s.content.includes('@everyone'))
  assertEquals(s.allowed_mentions.parse, [])
})

Deno.test('빈 값은 빼고, 긴 값은 자른다', () => {
  const b = alertBody('warning', 't', { a: '', b: null, c: 'x'.repeat(1000) }, 'k')
  const d = b.embeds[0].description
  assert(!d.includes('**a**') && !d.includes('**b**'))
  assert(d.length < 400)
})

Deno.test('웹훅이 없거나 전송이 실패해도 절대 던지지 않고, 같은 key 는 10분에 한 번', async () => {
  Deno.env.delete('DISCORD_ALERT_WEBHOOK')
  await opsAlert('critical', 'none', 't') // 아무 일도 없음
  Deno.env.set('DISCORD_ALERT_WEBHOOK', 'https://example.invalid/hook')
  const realFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (() => { calls++; return Promise.reject(new Error('down')) }) as typeof fetch
  try {
    await opsAlert('critical', 'same', 't')
    await opsAlert('critical', 'same', 't')
    assertEquals(calls, 1)
  } finally {
    globalThis.fetch = realFetch
    Deno.env.delete('DISCORD_ALERT_WEBHOOK')
  }
})
