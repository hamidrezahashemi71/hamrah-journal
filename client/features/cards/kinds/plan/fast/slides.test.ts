import { describe, expect, it } from 'vitest'

import { arrowStep, ASKED, atEdge, FIRST, lastPressOpen, refusedOf, resumeAt, SIDE_PICKED, stepFast, tileFrom, type FastState, type Refused } from './slides.ts'

/**
 * **What a step of «پلن سریع» does** (FAST-PLAN-1, D-1213) — the owner's brief of 2026-12-17 and his additions, each a case: a value the
 * field refuses never advances and is said; nothing is skipped; the last press opens once the target is in.
 *
 * Red-proofs, each against this file alone: a refused answer advancing; the last press open before the target's slide; the
 * 1R target that filled itself opening it on the stop's slide; a later answer refused by an earlier change saved over; an
 * arrow saving from the last slide; a stop on the wrong side taken.
 */
const TAKEN: Refused = { symbol: null, side: null, entry: null, stop: null, target: null }
const at = (slide: FastState['at'], rest: Partial<FastState> = {}): FastState => ({ ...FIRST, at: slide, ...rest })
const READ = { entryScaled: 415_000, stopScaled: 415_600, targetScaled: 413_800 }

describe('a forward step — the next icon, Enter, a pasted price, a pressed tile', () => {
  it('walks the five questions in the order of his brief, and saves after the last', () => {
    let state = FIRST
    const walked = [state.at]
    for (let step = 0; step < 4; step += 1) {
      const next = stepFast(state, { type: 'forward' }, TAKEN)
      expect(next.save).toBe(false)
      state = next.state
      walked.push(state.at)
    }
    expect(walked).toEqual(['symbol', 'side', 'entry', 'stop', 'target'])
    expect(stepFast(state, { type: 'forward' }, TAKEN).save).toBe(true)
  })

  it.each([...ASKED])('stays on «%s» while its answer is refused, says so, and saves nothing', (slide) => {
    const step = stepFast(at(slide), { type: 'forward' }, { ...TAKEN, [slide]: 'why' })
    expect(step).toEqual({ state: { at: slide, way: 'forward', said: slide }, save: false })
  })

  it('takes back what was said once he changes the answer, and on the next slide', () => {
    const refused = at('entry', { said: 'entry' })
    expect(stepFast(refused, { type: 'changed' }, TAKEN).state).toEqual(at('entry'))
    expect(stepFast(refused, { type: 'forward' }, TAKEN).state).toEqual(at('stop'))
  })

  it('goes back to the first answer an earlier change refused, rather than saving over it', () => {
    // The side turned over after the stop was typed: the stop is now on the wrong side of the entry.
    expect(stepFast(at('target'), { type: 'forward' }, { ...TAKEN, stop: 'wrong side' })).toEqual({ state: { at: 'stop', way: 'back', said: 'stop' }, save: false })
  })
})

describe('why a slide cannot be left', () => {
  const WORDS = { noSymbol: 'pick a symbol', noSide: 'press a side', enterPrice: 'enter the price', stopSide: 'wrong side' }
  const answers = { symbol: 'XAUUSD', sidePicked: true, direction: 'SHORT', ...READ } as const

  it('nothing, once every answer is read', () => {
    expect(refusedOf(answers, {}, WORDS)).toEqual(TAKEN)
  })

  it('says what is missing, each on its own slide', () => {
    const none = { symbol: null, sidePicked: false, direction: 'LONG', entryScaled: null, stopScaled: null, targetScaled: null } as const
    expect(refusedOf(none, {}, WORDS)).toEqual({ symbol: 'pick a symbol', side: 'press a side', entry: 'enter the price', stop: 'enter the price', target: 'enter the price' })
  })

  it('the form’s own refusal of a figure comes before «missing»: the box that reads nothing says why', () => {
    expect(refusedOf({ ...answers, entryScaled: null }, { entry_price_scaled: '2 decimals' }, WORDS).entry).toBe('2 decimals')
  })

  it('a stop on the entry’s wrong side, for each side, and at the entry itself', () => {
    expect(refusedOf({ ...answers, stopScaled: 414_000 }, {}, WORDS).stop).toBe('wrong side')
    expect(refusedOf({ ...answers, direction: 'LONG' }, {}, WORDS).stop).toBe('wrong side')
    expect(refusedOf({ ...answers, stopScaled: answers.entryScaled }, {}, WORDS).stop).toBe('wrong side')
    expect(refusedOf({ ...answers, direction: 'LONG', stopScaled: 414_000 }, {}, WORDS).stop).toBeNull()
  })
})

describe('a step back', () => {
  it('goes one question back, never before the first, and is never refused', () => {
    expect(stepFast(at('target'), { type: 'back' }, { ...TAKEN, target: 'why' }).state).toEqual(at('stop', { way: 'back' }))
    expect(stepFast(FIRST, { type: 'back' }, TAKEN)).toEqual({ state: FIRST, save: false })
  })
})

describe('the last press', () => {
  it('is open on the target’s slide with the three prices read', () => {
    expect(lastPressOpen('target', READ)).toBe(true)
  })

  it('is shut before the target’s slide, the 1R target already in the box or not', () => {
    for (const slide of ASKED.slice(0, 4)) expect(lastPressOpen(slide, READ), slide).toBe(false)
  })

  it.each(['entryScaled', 'stopScaled', 'targetScaled'] as const)('is shut while %s does not read', (price) => {
    expect(lastPressOpen('target', { ...READ, [price]: null })).toBe(false)
  })
})

describe('a draft that came back', () => {
  const typed = { symbol: 'XAUUSD', [SIDE_PICKED]: '1', entry: '4150.0', stop: '4156.0', target: '4144.0' }

  it('resumes at its first slide with no answer, else at the target', () => {
    expect(resumeAt(typed)).toBe('target')
    expect(resumeAt({ ...typed, target: '' })).toBe('target')
    expect(resumeAt({ ...typed, stop: ' ' })).toBe('stop')
    expect(resumeAt({ ...typed, entry: '' })).toBe('entry')
    expect(resumeAt({})).toBe('symbol')
  })

  it('asks for the side again unless he had pressed it — the form’s draft always holds one', () => {
    expect(resumeAt({ ...typed, direction: 'LONG', [SIDE_PICKED]: '' })).toBe('side')
  })
})

describe('the arrows', () => {
  it('leave a box only from the edge of its text, and never from a selection', () => {
    const caret = (start: number, end = start) => ({ start, end, length: 6 })
    expect(atEdge('ArrowLeft', caret(0))).toBe(true)
    expect(atEdge('ArrowRight', caret(6))).toBe(true)
    expect(atEdge('ArrowLeft', caret(6))).toBe(false)
    expect(atEdge('ArrowRight', caret(3))).toBe(false)
    expect(atEdge('ArrowRight', caret(0, 6))).toBe(false)
    expect(atEdge('ArrowLeft', { start: 0, end: 0, length: 0 })).toBe(true)
    expect(atEdge('ArrowRight', null)).toBe(true)
  })

  it('← and → walk the questions and never save: forward from the last one does nothing', () => {
    expect(ASKED.map((slide) => arrowStep(slide, 1)?.type ?? null)).toEqual(['forward', 'forward', 'forward', 'forward', null])
    expect(ASKED.map((slide) => arrowStep(slide, -1)?.type)).toEqual(ASKED.map(() => 'back'))
  })

  it('↑ and ↓ walk the tiles and stop at their ends; no other key does', () => {
    expect(tileFrom('ArrowDown', 0, 3)).toBe(1)
    expect(tileFrom('ArrowDown', 2, 3)).toBe(2)
    expect(tileFrom('ArrowUp', 0, 3)).toBe(0)
    expect(tileFrom('ArrowLeft', 1, 3)).toBeNull()
  })
})
