import { describe, expect, it } from 'vitest'

import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import {
  choose, DRAFTS_KEY, finishOf, freshRoutine, minutesText, readDraft, routineDraw, routineKeyOf, routineWeight, settle, silenceLeft, stepBack, stepForward, writeDraft,
  type RoutineState, type StepFacts,
} from './flow.ts'

/**
 * **«آیین پیش‌بازار»'s rules, pure** (SMB7-C, S1–S5; no DOM layer here, D-034): it never opens by itself — only his
 * press; nothing is drawn while a journal dialog is open; 1 / 2 / 3, the arrows and Esc as SMB7-B's questions; the
 * flow with a prep card and without one (S1's fallback slides); the No-Trade line before the end; the skips recorded;
 * his place kept in this browser.
 *
 * Red-proof, against this file alone: `routineDraw` answering FLOW for a view read with a draft in it — "never opens by
 * itself" failed.
 */
const LINE = 'No-Trade: وسط رنج / خلاف روز / بعد از E-Gap'
const VIEW = { refused: null, finished: false }
const PREP: StepFacts = { proposed: 'UP', called: null, prepUnconfirmed: true, noTradeWritten: false }
const BARE: StepFacts = { proposed: null, called: null, prepUnconfirmed: false, noTradeWritten: false }

/** Presses in a row, each effect taken as the journal accepted it. */
function walk(start: RoutineState, facts: StepFacts, presses: readonly (1 | 2 | 3)[]): { state: RoutineState; effects: unknown[] } {
  let state = start
  const effects: unknown[] = []
  for (const n of presses) {
    const press = choose(state, facts, n)
    if (press.effect !== null) effects.push(press.effect)
    state = press.effect === null ? press.state : settle(press.state, press.effect)
  }
  return { state, effects }
}

describe('what the day’s top row draws', () => {
  it('never opens by itself — the offer, even over a draft, until he presses «شروع آیین»', () => {
    expect(routineDraw({ view: VIEW, busy: false, open: false })).toBe('OFFER')
    expect(routineDraw({ view: VIEW, busy: false, open: true })).toBe('FLOW')
  })

  it('draws nothing while a dialog of the journal is open — the plan form, «ارسال», the calculator — and gives it back after', () => {
    expect(routineDraw({ view: VIEW, busy: true, open: true })).toBe('NOTHING')
    expect(routineDraw({ view: VIEW, busy: true, open: false })).toBe('NOTHING')
    expect(routineDraw({ view: { refused: null, finished: true }, busy: true, open: false })).toBe('NOTHING')
  })

  it('draws nothing before the journal answered, nor on a day that takes no routine; a finished one is its line', () => {
    expect(routineDraw({ view: null, busy: false, open: true })).toBe('NOTHING')
    for (const refused of ['NOT_TODAY', 'NO_CLOCK', 'SIM'] as const) expect(routineDraw({ view: { refused, finished: false }, busy: false, open: true })).toBe('NOTHING')
    expect(routineDraw({ view: { refused: null, finished: true }, busy: false, open: true })).toBe('DONE')
  })

  /** UX-11 item 20 (his ruling 2026-11-19 17:22): one visible cue before the broker's 10:30, quiet from that minute on. */
  it('weighs the offer by the clock — the cue only before a 10:30 it can name, quiet at it, after it and with no clock', () => {
    const deadline = '2026-11-10T08:30:00.000Z'
    expect(routineWeight(deadline, Date.parse('2026-11-10T08:29:00Z'))).toBe('CUE')
    expect(routineWeight(deadline, Date.parse('2026-11-10T08:30:00Z'))).toBe('QUIET')
    expect(routineWeight(deadline, Date.parse('2026-11-10T13:43:00Z'))).toBe('QUIET') // his screenshot's 15:43 broker (+02:00)
    expect(routineWeight(null, Date.parse('2026-11-10T05:00:00Z'))).toBe('QUIET') // no measured clock: nobody knows it is morning
  })
})

describe('the keys — as SMB7-B’s questions', () => {
  it('1 / 2 / 3 by the key or the physical key (a Farsi layout types other digits), Esc for later', () => {
    expect(routineKeyOf({ key: '2' }, 'rtl')).toEqual({ type: 'choose', n: 2 })
    expect(routineKeyOf({ key: '۳', code: 'Digit3' }, 'rtl')).toEqual({ type: 'choose', n: 3 })
    expect(routineKeyOf({ key: '1', code: 'Numpad1' }, 'ltr')).toEqual({ type: 'choose', n: 1 })
    expect(routineKeyOf({ key: 'Escape' }, 'rtl')).toEqual({ type: 'later' })
    expect(routineKeyOf({ key: '4' }, 'rtl')).toBeNull()
  })

  it('the arrows by the page’s direction: → steps back on a right-to-left page', () => {
    expect(routineKeyOf({ key: 'ArrowRight' }, 'rtl')).toEqual({ type: 'back' })
    expect(routineKeyOf({ key: 'ArrowLeft' }, 'rtl')).toEqual({ type: 'forward' })
    expect(routineKeyOf({ key: 'ArrowRight' }, 'ltr')).toEqual({ type: 'forward' })
  })

  it('a digit or an arrow typed into the No-Trade box is the box’s — Esc still folds the flow', () => {
    const box = { tagName: 'TEXTAREA' }
    expect(routineKeyOf({ key: '1', target: box }, 'rtl')).toBeNull()
    expect(routineKeyOf({ key: 'ArrowLeft', target: box }, 'rtl')).toBeNull()
    expect(routineKeyOf({ key: 'Escape', target: box }, 'rtl')).toEqual({ type: 'later' })
  })
})

describe('the five steps', () => {
  it('with a prep card: «دیدم», «تأیید» (his call and «تأیید پرپ»), strong, the No-Trade line, no morning card, the silence skipped', () => {
    const { state, effects } = walk(freshRoutine(LINE), PREP, [1, 1, 1, 1, 2, 2])
    expect(effects).toEqual([
      { type: 'STRUCTURE', trend: 'UP', call: 'UP', confirmPrep: true },
      { type: 'NO_TRADE', body: LINE },
      { type: 'FINISH', skipped: ['MORNING', 'SILENCE'], strength: 'STRONG' },
    ])
    expect(state).toMatchObject({ step: 4, trend: 'UP', strength: 'STRONG', morning: 'SKIPPED' })
  })

  it('without one — S1’s fallback slides: the three calls straight away, a range day asks no strength', () => {
    const afterSeen = choose(freshRoutine(LINE), BARE, 1).state
    expect(afterSeen).toMatchObject({ step: 1, sub: 'CHANGE' })
    const { state, effects } = walk(afterSeen, BARE, [3])
    expect(effects).toEqual([{ type: 'STRUCTURE', trend: 'RANGE', call: 'RANGE', confirmPrep: false }])
    expect(state).toMatchObject({ step: 2, trend: 'RANGE', strength: null })
    expect(finishOf({ ...state, morning: 'MADE' }, false)).toEqual({ type: 'FINISH', skipped: [], strength: null })
  })

  it('confirming his own call writes no call; «تغییر» opens the three; changing to range drops a strength given before', () => {
    const atRead = { ...freshRoutine(LINE), step: 1, seen: true }
    expect(choose(atRead, { ...PREP, called: 'UP' }, 1).effect).toEqual({ type: 'STRUCTURE', trend: 'UP', call: null, confirmPrep: true })
    expect(choose(atRead, PREP, 2).state.sub).toBe('CHANGE')
    expect(settle({ ...atRead, strength: 'WEAK' }, { type: 'STRUCTURE', trend: 'RANGE', call: 'RANGE', confirmPrep: false })).toMatchObject({ strength: null, step: 2 })
  })

  it('the No-Trade line is asked for once: written, the press moves on; an empty box sends nothing', () => {
    const atLine = { ...freshRoutine(LINE), step: 2 }
    expect(choose(atLine, { ...PREP, noTradeWritten: true }, 1)).toEqual({ state: { ...atLine, step: 3 }, effect: null })
    expect(choose({ ...atLine, line: '   ' }, PREP, 1)).toEqual({ state: { ...atLine, line: '   ' }, effect: null })
  })

  it('the morning card made is not a skip; the five minutes run out is not a skip either', () => {
    const atMorning = { ...freshRoutine(LINE), step: 3 }
    expect(choose(atMorning, PREP, 1).effect).toEqual({ type: 'MORNING' })
    const made = settle(atMorning, { type: 'MORNING' })
    expect(made).toMatchObject({ morning: 'MADE', step: 4 })
    expect(finishOf(made, false)).toEqual({ type: 'FINISH', skipped: [], strength: null })
    expect(choose(made, PREP, 1).effect).toBeNull() // only «رد کردن» (2) ends the silence early
  })

  it('the arrows: back one step; forward only over a step behind him, never into the finish', () => {
    const fresh = freshRoutine(LINE)
    expect(stepForward(fresh, PREP)).toBe(fresh)
    const seen = { ...fresh, seen: true }
    expect(stepForward(seen, PREP)).toMatchObject({ step: 1, sub: 'READ' })
    expect(stepBack({ ...seen, step: 2, sub: 'STRENGTH' }, BARE)).toMatchObject({ step: 1, sub: 'CHANGE' })
    expect(stepForward({ ...seen, step: 4 }, PREP).step).toBe(4)
  })
})

describe('the five minutes', () => {
  it('counts down from 5:00 and never below zero', () => {
    const from = '2026-11-10T10:10:00+03:30'
    expect(minutesText(silenceLeft(from, Date.parse(from)))).toBe('5:00')
    expect(minutesText(silenceLeft(from, Date.parse(from) + 53_400))).toBe('4:07')
    expect(silenceLeft(from, Date.parse(from) + 600_000)).toBe(0)
  })
})

describe('his place, kept in this browser (UX rule 4)', () => {
  const memory = (): ReadableStorage & WritableStorage => {
    const values = new Map<string, string>()
    return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  }

  it('reads back what was written, per account and day; the finish takes out only its own', () => {
    const store = memory()
    const state = { ...freshRoutine(LINE), step: 2, seen: true, trend: 'RANGE' as const }
    writeDraft(() => store, 'a/2026-11-10', state)
    writeDraft(() => store, 'a/2026-11-11', freshRoutine(LINE))
    expect(readDraft(() => store, 'a/2026-11-10')).toEqual(state)
    writeDraft(() => store, 'a/2026-11-10', null)
    expect(readDraft(() => store, 'a/2026-11-10')).toBeNull()
    expect(readDraft(() => store, 'a/2026-11-11')).not.toBeNull()
  })

  it('reads a refused or damaged store as no draft, and never throws', () => {
    const broken = { getItem: (): string => { throw new Error('denied') }, setItem: (): void => { throw new Error('denied') } }
    expect(readDraft(() => broken, 'a/d')).toBeNull()
    expect(() => { writeDraft(() => broken, 'a/d', freshRoutine(LINE)) }).not.toThrow()
    const store = memory()
    store.setItem(DRAFTS_KEY, '{"a/d": {"step": 9}}')
    expect(readDraft(() => store, 'a/d')).toBeNull()
  })
})
