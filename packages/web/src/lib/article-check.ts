import type { ContentBlock } from '../types/content-blocks'
import { stripMarkdownText } from './content-blocks'

export interface ArticleCheck {
  prompt: string
  answers: string[]
  correct: string
}

// Reuse one published set of labels and descriptions. Never mix unrelated sections
// or invent a wrong definition. Skip blocks that would make a poor question.
export function articleCheck(blocks: ContentBlock[]): ArticleCheck | null {
  for (const block of blocks) {
    if (block.type !== 'feature_cards' && block.type !== 'numbered_list') continue
    const items = block.props.items
    if (!Array.isArray(items)) continue
    const pairs = []
    const labels = new Set<string>()
    const prompts = new Set<string>()
    for (const item of items) {
      if (!item || typeof item.description !== 'string') continue
      const title = 'title' in item ? item.title : item.heading
      if (typeof title !== 'string') continue
      const label = stripMarkdownText(title).trim()
      const text = stripMarkdownText(item.description).trim()
      if (!label || label.length > 58 || text.length < 12 || text.length > 220) continue
      if (labels.has(label.toLowerCase()) || prompts.has(text.toLowerCase())) continue
      labels.add(label.toLowerCase())
      prompts.add(text.toLowerCase())
      pairs.push({ label, text })
      if (pairs.length === 3) break
    }
    if (pairs.length < 2) continue
    const { text, label } = pairs[0]
    // Blank out vocabulary in example sentences, including repeated occurrences.
    const literal = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const term = /^[a-z0-9]/i.test(label) && /[a-z0-9]$/i.test(label) ? '\\b' + literal + '\\b' : literal
    const prompt = text.replace(new RegExp(term, 'giu'), '____')
    if (prompt.replaceAll('____', '').trim().length < 10) continue
    // Keep the options stable through rerenders without always placing the answer first.
    const answers = pairs.map((pair) => pair.label)
    const offset = text.length % answers.length
    return { prompt, answers: [...answers.slice(offset), ...answers.slice(0, offset)], correct: label }
  }
  return null
}
