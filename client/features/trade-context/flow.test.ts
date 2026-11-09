import { describe, expect, it } from 'vitest'

import { ContextAnswersSchema } from '../../../shared/schemas/trade-context.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { backArrowOf, flowFrom, isAsked, keyOf, lineOf, readDrafts, stepFlow, submissionOf, withDraft, writeDrafts, DRAFTS_KEY, type AskFacts } from './flow.ts'
import { TRADE_CONTEXT_WORDS } from './locale/index.ts'

/**
 * **The five context questions' rules, as cases** (SMB7-B, D-936) — the brief's tests that live in the client: offered
 * once and never asked again; never while a dialog is open (order entry, S5); a skip skips the rest; the keys 1 / 2 / 3,
 * the arrows and Esc; the fifth answer saves (R3). No DOM (D-034): the component draws what these decide.
 *
 * Red-proofs, each against this file alone: the `busy` clause dropped from `isAsked` (the order-entry cases red); the
 * `answered` clause dropped (the never-again case red); `ANSWER_CODES` not read (the Farsi-layout case red).
 */
const OPEN: AskFacts = { asks: true, open: true, answered: false, started: false, busy: false }

describe('whether the card asks', () => {
  it('offers the questions on an open trade never answered', () => {
    expect(isAsked(OPEN)).toBe(true)
  })

  it('never asks again once the five are written — answered or skipped', () => {
    expect(isAsked({ ...OPEN, answered: true })).toBe(false)
    expect(isAsked({ ...OPEN, answered: true, started: true })).toBe(false)
  })

  it('never on a kind that does not ask — a #plan, a #live holding its trade’s ticket', () => {
    expect(isAsked({ ...OPEN, asks: false })).toBe(false)
    expect(isAsked({ ...OPEN, asks: false, started: true })).toBe(false)
  })

  it('offers only while the trade is open (R1) — but lets a flow he began then be finished after the close', () => {
    expect(isAsked({ ...OPEN, open: false })).toBe(false)
    expect(isAsked({ ...OPEN, open: false, started: true })).toBe(true)
  })

  it('shows nothing while a dialog of the journal is open — its order entry — not the offer, not a flow he began', () => {
    expect(isAsked({ ...OPEN, busy: true })).toBe(false)
    expect(isAsked({ ...OPEN, busy: true, started: true })).toBe(false)
  })
})

describe('one question per screen, and the fifth answer saves', () => {
  it('moves on with each answer and sends the five with the fifth — «نمی‌دانم» as UNKNOWN', () => {
    let flow = flowFrom([])
    for (const value of ['YES', 'NO', 'UNKNOWN', 'YES'] as const) {
      const step = stepFlow(flow, { type: 'answer', value })
      expect(step.submit).toBeNull()
      flow = step.flow
    }
    expect(flow).toEqual({ answers: ['YES', 'NO', 'UNKNOWN', 'YES'], index: 4 })
    expect(stepFlow(flow, { type: 'answer', value: 'NO' }).submit).toEqual({ fresh_move: 'YES', volume: 'NO', institutions: 'UNKNOWN', catalyst: 'YES', strength: 'NO' })
  })

  it('steps back, never before the first; forward only over what he answered, never into the save', () => {
    const flow = { answers: ['YES', 'NO'] as const, index: 2 }
    expect(stepFlow(flow, { type: 'back' }).flow.index).toBe(1)
    expect(stepFlow({ ...flow, index: 0 }, { type: 'back' }).flow.index).toBe(0)
    expect(stepFlow({ ...flow, index: 1 }, { type: 'forward' }).flow.index).toBe(2)
    expect(stepFlow(flow, { type: 'forward' }).flow.index).toBe(2)
    const full = { answers: ['YES', 'NO', 'YES', 'NO', 'YES'] as const, index: 3 }
    expect(stepFlow(full, { type: 'forward' })).toEqual({ flow: { ...full, index: 4 }, submit: null })
    expect(stepFlow({ ...full, index: 4 }, { type: 'forward' })).toEqual({ flow: { ...full, index: 4 }, submit: null })
  })

  it('changes an answer he stepped back to, and keeps the ones after it', () => {
    const step = stepFlow({ answers: ['YES', 'NO', 'YES'], index: 1 }, { type: 'answer', value: 'UNKNOWN' })
    expect(step).toEqual({ flow: { answers: ['YES', 'UNKNOWN', 'YES'], index: 2 }, submit: null })
  })

  it('opens at his next unanswered question over a draft', () => {
    expect(flowFrom(['YES', 'NO'])).toEqual({ answers: ['YES', 'NO'], index: 2 })
    expect(flowFrom(['YES', 'NO', 'YES', 'NO', 'YES'])).toEqual({ answers: ['YES', 'NO', 'YES', 'NO', 'YES'], index: 4 })
  })
})

describe('a skip skips the rest', () => {
  it('stores what he answered and SKIPPED after it — all five from the offer — in a shape the route takes', () => {
    expect(submissionOf([])).toEqual({ fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' })
    expect(submissionOf(['YES', 'UNKNOWN'])).toEqual({ fresh_move: 'YES', volume: 'UNKNOWN', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' })
    for (const answers of [[], ['NO'], ['YES', 'NO', 'UNKNOWN', 'YES']] as const) expect(ContextAnswersSchema.safeParse(submissionOf(answers)).success).toBe(true)
  })
})

describe('the keys', () => {
  it('reads 1 / 2 / 3 as بله / خیر / نمی‌دانم — the digit typed, or the key pressed on a Farsi layout or the keypad', () => {
    for (const [digit, persian, value] of [['1', '۱', 'YES'], ['2', '۲', 'NO'], ['3', '۳', 'UNKNOWN']] as const) {
      expect(keyOf({ key: digit }, 'rtl')).toEqual({ type: 'answer', value })
      expect(keyOf({ key: persian, code: `Digit${digit}` }, 'rtl')).toEqual({ type: 'answer', value })
      expect(keyOf({ key: digit, code: `Numpad${digit}` }, 'ltr')).toEqual({ type: 'answer', value })
    }
  })

  it('names the arrow that steps back on the page — → right to left, ← left to right — as the keys line says', () => {
    expect(backArrowOf('rtl')).toBe('→')
    expect(backArrowOf('ltr')).toBe('←')
    expect(keyOf({ key: backArrowOf('rtl') === '→' ? 'ArrowRight' : 'ArrowLeft' }, 'rtl')).toEqual({ type: 'back' })
  })

  it('reads Esc as «بعداً», and the arrow that points back by the page’s direction as back', () => {
    expect(keyOf({ key: 'Escape' }, 'rtl')).toEqual({ type: 'later' })
    expect(keyOf({ key: 'ArrowRight' }, 'rtl')).toEqual({ type: 'back' })
    expect(keyOf({ key: 'ArrowLeft' }, 'rtl')).toEqual({ type: 'forward' })
    expect(keyOf({ key: 'ArrowLeft' }, 'ltr')).toEqual({ type: 'back' })
    expect(keyOf({ key: 'ArrowRight' }, 'ltr')).toEqual({ type: 'forward' })
  })

  it('reads nothing else — 4, a letter, Enter belong to whatever has them', () => {
    for (const key of ['4', '0', 'n', 'Enter', ' ', 'Tab']) expect(keyOf({ key, code: key === '4' ? 'Digit4' : '' }, 'ltr')).toBeNull()
  })
})

describe('the draft, kept in this browser until the fifth', () => {
  const store = (initial: Record<string, string> = {}) => {
    const items = new Map(Object.entries(initial))
    return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) }, items }
  }
  const refusing = { getItem: (): string | null => { throw new Error('denied') }, setItem: (): void => { throw new Error('denied') } }

  it('keeps each card’s answers, and forgets them once sent', () => {
    const storage = store()
    const kept = withDraft({}, 'trade-1', ['YES', 'NO'])
    writeDrafts(() => storage, kept)
    expect(readDrafts(() => storage)).toEqual({ 'trade-1': ['YES', 'NO'] })
    expect(withDraft(kept, 'trade-1', null)).toEqual({})
    expect(withDraft(kept, 'trade-2', [])).toEqual(kept)
  })

  it('reads a refused, unreadable or foreign store as no draft, and never throws', () => {
    expect(readDrafts(() => refusing)).toEqual({})
    expect(readDrafts(() => store({ [DRAFTS_KEY]: '{not json' }))).toEqual({})
    expect(readDrafts(() => store({ [DRAFTS_KEY]: JSON.stringify({ x: ['MAYBE'] }) }))).toEqual({})
    expect(() => { writeDrafts(() => refusing, {}) }).not.toThrow()
  })
})

describe('the card’s line', () => {
  it('says each answer in words — and all five skipped as one word', () => {
    const fa = wordsFor(TRADE_CONTEXT_WORDS, 'fa')
    expect(lineOf({ fresh_move: 'YES', volume: 'NO', institutions: 'UNKNOWN', catalyst: 'YES', strength: 'SKIPPED' }, fa))
      .toBe('کانتکست: حرکت تازه بله · حجم خیر · پول نهادی نمی‌دانم · محرک بله · قدرت رد شد')
    expect(lineOf({ fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' }, fa)).toBe('کانتکست: رد شد')
    expect(lineOf({ fresh_move: 'NO', volume: 'YES', institutions: 'YES', catalyst: 'NO', strength: 'YES' }, wordsFor(TRADE_CONTEXT_WORDS, 'en')))
      .toBe('Context: fresh move no · volume yes · institutions yes · catalyst no · strength yes')
  })
})
