// ops-audit — 권한 노출 자가 점검 결과를 바깥 감시(ops-watchdog)에 돌려준다.
//
// 감시 워커가 한 시간마다 `x-ops-token` 헤더로 부른다(OPS_AUDIT_TOKEN, 플랫폼 JWT 는 끔).
// 함수 안에서 service_role 로 ops_security_audit()(299) 를 실행하고 결과 JSON 만 돌려준다.
// 읽기 전용이며 개인정보는 없다(표·뷰·함수·정책 이름뿐). 토큰이 틀리면 404 — 존재를 드러내지 않는다.
import { createClient } from '@supabase/supabase-js'

const ENV = (k: string) => Deno.env.get(k)

async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  const ua = new Uint8Array(x)
  const ub = new Uint8Array(y)
  let diff = 0
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i]
  return diff === 0
}

Deno.serve(async (req) => {
  const token = ENV('OPS_AUDIT_TOKEN')
  if (req.method !== 'POST' || !token || token.length < 24 || !(await sameSecret(req.headers.get('x-ops-token') ?? '', token))) {
    return new Response('Not found', { status: 404 })
  }
  const svc = createClient(ENV('SUPABASE_URL')!, ENV('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await svc.rpc('ops_security_audit')
  if (error) {
    console.error('[ops-audit] ops_security_audit failed:', error.message)
    return Response.json({ ok: false, error: error.message.slice(0, 300) }, { status: 500 })
  }
  return Response.json({ ok: true, audit: data })
})
