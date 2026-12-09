// The JSON a model returned, without the wrapping some models put around it.
//
// Gemma 4 (image reading since 2026-12-09) writes its reasoning first — `<thought>…</thought>` —
// and only then the answer; other models wrap JSON in ```json fences or add a sentence. Measured on
// production: the live check got `<thought>The user wants to know the background color…` and no
// JSON at all. Every parser of model output goes through this, so a model that thinks out loud is
// read the same way as one that does not.
const THOUGHT = /<(thought|think|thinking|reasoning)>[\s\S]*?<\/\1>/gi
const OPEN_THOUGHT = /^<(thought|think|thinking|reasoning)>/i

export function modelJsonText(text: string): string {
  let t = (text ?? '').replace(THOUGHT, '').trim()
  // A thought block that never closed (the output budget ran out mid-thought, or the model forgot):
  // the answer, if any, is the first JSON value after it.
  if (OPEN_THOUGHT.test(t)) {
    const at = t.search(/[[{]/)
    t = at >= 0 ? t.slice(at) : ''
  }
  if (t.startsWith('```')) t = t.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim()
  // A sentence before or after the object: keep the outermost JSON value.
  if (t && !t.startsWith('{') && !t.startsWith('[')) {
    const start = t.search(/[[{]/)
    const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'))
    if (start >= 0 && end > start) t = t.slice(start, end + 1)
  }
  return t.trim()
}
