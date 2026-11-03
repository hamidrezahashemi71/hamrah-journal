import type { StoredDayFacts } from '../../../shared/schemas/day-review.ts'

/**
 * **«نکته‌های امروز» in day.md's English** (MENTOR-1B) — v13's frozen `tips`, one line each: the time shown, why (the
 * reason's code, as the CSVs name codes), where, the mentor, his lesson's own words and what he answered. A snapshot
 * from before v13, or one that did not read them, says nothing — never "none".
 */
const ANSWERS = { USEFUL: 'useful', NOT_NOW: 'not now' } as const

export function tipFactLines(facts: StoredDayFacts): string[] {
  if (!('tips' in facts) || facts.tips === null) return []
  if (facts.tips.length === 0) return ['- Tips shown: none.']
  return [
    `- Tips shown (n=${String(facts.tips.length)}):`,
    ...facts.tips.map((tip) => `  - ${tip.shown_at.slice(11, 16)} ${tip.reason} (${tip.slot}), ${tip.mentor}: ${tip.text_fa} — ${tip.response === null ? 'not answered' : ANSWERS[tip.response]}.`),
  ]
}
