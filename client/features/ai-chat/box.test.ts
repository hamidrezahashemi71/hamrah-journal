import { describe, expect, it } from 'vitest'

import type { AiToday } from '../../../shared/ai/wire.ts'
import { answerOf, boxView, planSeedOf, serverOlderThanPage, tokens } from './box.ts'
import { createSseReader } from './sse.ts'

/**
 * Red-proofs, each against this file alone: `AI_KEY_WARN_DAYS` read as `< 7`; the analysis link left out of the seed;
 * the reader's buffer reset on every chunk — each turned a case below red.
 */
const KEY = { set: true as const, last4: 'abcd', expires_on: '2026-11-04', days_left: 7 }
const today = (changed: Partial<AiToday> = {}): AiToday => ({
  day: '2026-10-28',
  verdict: { open: true, gate: 'MORNING', planCardId: null },
  meter: { used: 0, budget: 50_000 },
  key: KEY,
  thread: [],
  ...changed,
})
const LABELS = { trigger: 'شرط ورود', invalidation: 'ابطال' }

describe('the box', () => {
  it('may send in an open gate, and says the key expires from 7 days out', () => {
    expect(boxView(today(), false)).toEqual({ reason: null, gate: 'MORNING', expiresIn: 7, canSend: true })
    expect(boxView(today({ key: { ...KEY, days_left: 8 } }), false).expiresIn).toBeNull()
    expect(boxView(today({ key: { ...KEY, days_left: 0 } }), false).expiresIn).toBe(0)
  })

  it('is read-only with the reason when the gate is closed, and busy while an answer streams', () => {
    expect(boxView(today({ verdict: { open: false, reason: 'POSITION' } }), false)).toMatchObject({ reason: 'POSITION', canSend: false })
    expect(boxView(today({ verdict: { open: false, reason: 'SIM' } }), false)).toMatchObject({ reason: 'SIM', canSend: false })
    expect(boxView(today(), true)).toMatchObject({ reason: 'BUSY', canSend: false })
    expect(boxView(today({ day: null }), false)).toMatchObject({ reason: 'NO_DAY', canSend: false })
  })

  it('writes tokens in Latin digits, grouped', () => {
    expect(tokens(12_400)).toBe('12,400')
  })
})

describe('«ساخت #plan»', () => {
  const answer = 'سناریو.\n\n```scenario\n{"symbol":"XAUUSD","direction":"SHORT","entry":"2345.10","stop":"2350.00","target":"2330.55","trigger":"رد از سطح","invalidation":"بسته شدن بالای 2350.00"}\n```'

  it('opens the plan with exactly the scenario’s numbers, its two lines and the analysis it was saved as', () => {
    const { text, scenario } = answerOf({ body: answer })
    expect(text).toBe('سناریو.')
    expect(scenario && planSeedOf(scenario, () => 100, 'card-1', LABELS)).toEqual({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 234510, stop_price_scaled: 235000, target_price_scaled: 233055,
      body: 'شرط ورود: رد از سطح\nابطال: بسته شدن بالای 2350.00', analysis_card_id: 'card-1',
    })
  })

  it('offers nothing for a symbol this account does not define', () => {
    const { scenario } = answerOf({ body: answer })
    expect(scenario && planSeedOf(scenario, () => null, null, LABELS)).toBeNull()
  })
})

describe('the stream reader', () => {
  it('reads whole events across chunks that cut them anywhere', () => {
    const reader = createSseReader()
    const wire = 'data: {"type":"delta","text":"سل"}\n\ndata: {"type":"delta","text":"ام"}\n\ndata: {"type":"refused","reason":"BUDGET"}\n\n'
    const got = [wire.slice(0, 7), wire.slice(7, 40), wire.slice(40)].flatMap((chunk) => reader.push(chunk))
    expect(got).toEqual([{ type: 'delta', text: 'سل' }, { type: 'delta', text: 'ام' }, { type: 'refused', reason: 'BUDGET' }])
  })
})

describe('a server older than the page (AI-1B item 00)', () => {
  const A = 'a'.repeat(40)
  const B = 'b'.repeat(40)
  it('says restart only when both commits are known and differ', () => {
    expect(serverOlderThanPage(A, B)).toBe(true)
    expect(serverOlderThanPage(A, A)).toBe(false)
    expect(serverOlderThanPage(null, B)).toBe(false)
    expect(serverOlderThanPage(A, null)).toBe(false)
  })
})
