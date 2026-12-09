/**
 * Reading JSON out of model output (supabase/functions/_shared/model-json.ts). The gemma case is
 * the production answer from 2026-12-09: reasoning first, then the object.
 */
import { describe, it, expect } from 'vitest'
import { modelJsonText } from '../../../../../supabase/functions/_shared/model-json.ts'
import { smokePassed } from '../../../../../supabase/functions/_shared/ai-model-autopilot.ts'

describe('modelJsonText', () => {
  it('drops a closed thought block (gemma-4)', () => {
    const out = '<thought>The user wants to know the background color and the number. Red, 47.</thought>\n{"color":"red","number":47}'
    expect(JSON.parse(modelJsonText(out))).toEqual({ color: 'red', number: 47 })
    expect(smokePassed('vision', out)).toBe(true)
  })
  it('recovers the answer after an unclosed thought', () => {
    expect(JSON.parse(modelJsonText('<think>red card, 47\n{"color":"red","number":47}'))).toEqual({ color: 'red', number: 47 })
  })
  it('a thought with no answer is not JSON (the check fails, as it should)', () => {
    expect(smokePassed('vision', '<thought>The user wants to know the background color and the')).toBe(false)
  })
  it('still handles fences and a sentence around the object', () => {
    expect(JSON.parse(modelJsonText('```json\n{"a":1}\n```'))).toEqual({ a: 1 })
    expect(JSON.parse(modelJsonText('Here you go: {"cards":[{"q":"x"}]} Hope it helps.'))).toEqual({ cards: [{ q: 'x' }] })
    expect(JSON.parse(modelJsonText('[1,2]'))).toEqual([1, 2])
  })
  it('leaves plain JSON alone', () => {
    expect(modelJsonText('  {"sum": 5}  ')).toBe('{"sum": 5}')
  })
})
