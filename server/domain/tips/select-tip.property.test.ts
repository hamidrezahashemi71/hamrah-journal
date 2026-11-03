import { describe, expect, it } from 'vitest'

import { TIP_REASONS, type LessonTrigger, LESSON_TRIGGER_CODES } from '../../../shared/lessons/triggers.ts'
import type { Lesson, LessonImpression } from '../../../shared/schemas/lesson.ts'
import { TIP_REASON_RULES } from '../../../shared/tips/reasons.ts'
import { isOpenTradeTip } from '../../../shared/tips/seed-tips.ts'
import { ACCOUNT, at, DAY, lesson, OTHER_ACCOUNT, shown, state, T10_SOURCE, T2_SOURCE } from '../../test-support/tips.ts'
import { daysApart } from './candidates.ts'
import { selectTip, type Position } from './select-tip.ts'

/**
 * **`selectTip`'s rules as properties** (MENTOR-1B; scope-warden's redirect) — five hundred random libraries and
 * histories from a seeded generator, so a failure replays exactly. Two kinds of claim: the answer does not depend on the
 * order the lessons and impressions arrive in, and every answer keeps every rule (the cap with its exemptions and the
 * rotation's reserve, once a day, the gap with its waivers, ACTIVE and in scope).
 */
function generator(seed: number): () => number {
  let state32 = seed >>> 0
  return () => {
    state32 = (Math.imul(state32 ^ (state32 >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0
    return state32 / 0x1_0000_0000
  }
}

const NOW = at('15:00')
const DAYS = ['2026-10-08', '2026-10-12', '2026-10-14', '2026-10-17', '2026-10-19', DAY]

function world(random: () => number) {
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
  const lessons: Lesson[] = Array.from({ length: 2 + Math.floor(random() * 10) }, (_, index) => lesson(index + 1, {
    status: pick(['ACTIVE', 'ACTIVE', 'ACTIVE', 'DRAFT', 'ARCHIVED'] as const),
    polarity: pick(['STRENGTH', 'WEAKNESS'] as const),
    account_id: pick([null, null, null, ACCOUNT, OTHER_ACCOUNT]),
    pinned: random() < 0.25,
    triggers: LESSON_TRIGGER_CODES.filter(() => random() < 0.2),
    source_ref: pick([null, null, null, null, T2_SOURCE, T10_SOURCE]),
  }))
  const impressions: LessonImpression[] = Array.from({ length: Math.floor(random() * 14) }, () => {
    const day = pick(DAYS)
    const responded = pick([null, null, 'USEFUL', 'NOT_NOW'] as const)
    return shown(1 + Math.floor(random() * lessons.length), day, pick(['09:00', '11:30', '14:00', '16:00']), {
      account_id: pick([ACCOUNT, ACCOUNT, OTHER_ACCOUNT]), trigger_code: pick(TIP_REASONS),
      response: responded, responded_at: responded === null ? null : `${day}T17:00:00+03:30`,
    })
  })
  const settings = { max_per_day: Math.floor(random() * 6), repeat_gap_days: 1 + Math.floor(random() * 9) }
  return { lessons, impressions, settings, reason: pick(TIP_REASONS), position: pick(['OPEN', 'FLAT', 'UNKNOWN'] as const satisfies readonly Position[]) }
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other] as T, copy[index] as T]
  }
  return copy
}

describe('selectTip over random libraries and histories', () => {
  const cases = Array.from({ length: 500 }, (_, index) => ({ seed: index + 1, ...world(generator(index + 1)) }))

  it('answers the same whatever order the lessons and impressions come in', () => {
    for (const one of cases) {
      const random = generator(one.seed * 7919)
      const asked = state(one.reason, { position: one.position, settings: one.settings })
      const first = selectTip(asked, one.lessons, one.impressions, NOW)?.lesson.id ?? null
      const again = selectTip(asked, shuffled(one.lessons, random), shuffled(one.impressions, random), NOW)?.lesson.id ?? null
      expect(again, `seed ${String(one.seed)}`).toBe(first)
    }
  })

  it('keeps every rule in every answer', () => {
    let answered = 0
    for (const one of cases) {
      const rule = TIP_REASON_RULES[one.reason]
      const choice = selectTip(state(one.reason, { position: one.position, settings: one.settings }), one.lessons, one.impressions, NOW)
      if (choice === null) continue
      answered += 1
      const why = `seed ${String(one.seed)}`
      const seen = one.impressions.filter((row) => Date.parse(row.shown_at) <= NOW.getTime())
      const today = seen.filter((row) => row.account_id === ACCOUNT && row.broker_day === DAY)
      const counted = today.filter((row) => TIP_REASON_RULES[row.trigger_code].cap === 'counted').length
      expect(one.settings.max_per_day, why).toBeGreaterThan(0)
      expect(choice.lesson.status, why).toBe('ACTIVE')
      expect([null, ACCOUNT], why).toContain(choice.lesson.account_id)
      expect(choice.slot, why).toBe(rule.slot)
      if (rule.cap === 'counted') expect(counted + rule.leaves, why).toBeLessThan(one.settings.max_per_day)
      if (rule.perDay === 'once') expect(today.some((row) => row.trigger_code === one.reason), why).toBe(false)
      if (one.position === 'OPEN') expect(rule.whileOpen, why).toBe('shown')
      if (seen.length === 0) continue
      const tagged = rule.candidates === 'every-active' || choice.lesson.triggers.includes(one.reason as LessonTrigger)
      const last = seen.filter((row) => row.lesson_id === choice.lesson.id).map((row) => row.broker_day).sort().at(-1)
      if (tagged && rule.gap === 'kept' && last !== undefined) {
        const gap = one.position === 'OPEN' && rule.whileOpenLead === 'open-trade-tip' && isOpenTradeTip(choice.lesson) ? 1 : one.settings.repeat_gap_days
        expect(daysApart(DAY, last), why).toBeGreaterThanOrEqual(gap)
      }
      if (!tagged) expect(rule.fallback === 'pinned' && choice.lesson.pinned && last !== DAY, why).toBe(true)
    }
    expect(answered).toBeGreaterThan(50)
  })
})
