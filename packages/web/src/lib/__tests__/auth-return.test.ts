import { beforeEach,describe,expect,it } from 'vitest'
import { safeAuthReturn,rememberAuthReturn,consumeAuthReturn } from '../auth-return'
beforeEach(() => { sessionStorage.clear(); localStorage.clear() })
describe('brain article OAuth destination',()=>{
  it('only accepts existing internal brain routes',()=>{
    for(const path of ['/brain','/brain/training','/brain/play/codeBreak','/brain/play/makeNumber?utm_source=blog']) expect(safeAuthReturn(path)).toBe(path)
    for(const path of ['https://evil.test','//evil.test','/\\evil.test','/brain/play/quickEye','/dashboard','/brain/play/unknown','/brain/../auth/login','/brain#token']) {
      if(path==='/brain#token')expect(safeAuthReturn(path)).toBe('/brain')
      else expect(safeAuthReturn(path)).toBeNull()
    }
  })
  it('consumes a destination once and clears stale destinations on unrelated sign-in',()=>{
    rememberAuthReturn('/brain/play/codeBreak')
    expect(consumeAuthReturn()).toBe('/brain/play/codeBreak')
    expect(consumeAuthReturn()).toBeNull()
    rememberAuthReturn('/brain/play/mazeRun')
    rememberAuthReturn(null)
    expect(consumeAuthReturn()).toBeNull()
  })
})

describe('starter pack auth destination', () => {
  const path = '/start/aabbccdd-0123-4567-89ab-0123456789ab'

  it('accepts an existing starter route shape and blocks other paths', () => {
    expect(safeAuthReturn(path)).toBe(path)
    expect(safeAuthReturn('/start/not-an-id')).toBeNull()
    expect(safeAuthReturn('https://elsewhere.test' + path)).toBeNull()
  })

  it.each(['/start', path.replace('/start/', '/marketplace/')])('returns guests to %s after OAuth or email confirmation', (route) => {
    rememberAuthReturn(route)
    expect(consumeAuthReturn()).toBe(route)
    rememberAuthReturn(route, true)
    sessionStorage.clear()
    expect(consumeAuthReturn()).toBe(route)
    expect(consumeAuthReturn()).toBeNull()
    expect(safeAuthReturn(route + '/other')).toBeNull()
    expect(safeAuthReturn('/marketplace/not-an-id')).toBeNull()
  })

  it('recovers the selected pack when email confirmation opens a new tab', () => {
    rememberAuthReturn(path, true)
    sessionStorage.clear()
    expect(consumeAuthReturn()).toBe(path)
    expect(consumeAuthReturn()).toBeNull()
  })
})
