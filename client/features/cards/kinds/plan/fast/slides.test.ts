import { describe, expect, it } from 'vitest'

import { arrowStep, ASKED, atEdge, FIRST, keptRows, lastPressOpen, refusedOf, resumeAt, SIDE_PICKED, stepFast, tileFrom, type FastState, type Refused } from './slides.ts'

/**
 * **What a step of «پلن سریع» does** (FAST-PLAN-1, D-1213) — the owner's brief of 2026-12-17 and his additions, each a case: a value the
 * field refuses never advances and is said; nothing is skipped; the last press opens once the target is in; the risk slide
 * opens only for a check that fails (D-1214).
 *
 * Red-proofs, each against this file alone: a refused answer advancing; the last press open before the target's slide; the
 * 1R target that filled itself opening it on the stop's slide; a later answer refused by an earlier change saved over; an
 * arrow saving from the last slide; a stop on the wrong side taken; the risk slide shown with nothing failing, and skipped with a failing row; a figure pasted
 * on it saving the plan; a check's answer taken after he changed the plan.
 */
const TAKEN: Refused = { symbol: null, side: null, entry: null, stop: null, target: null }
const at = (slide: FastState['at'], rest: Partial<FastState> = {}): FastState => ({ ...FIRST, at: slide, ...rest })
const READ = { entryScaled: 415_000, stopScaled: 415_600, targetScaled: 413_800 }

describe('a forward step — the next icon, Enter, a pasted price, a pressed tile', () => {
  it('walks the five questions in the order of his brief, and asks the checks after the last — it saves nothing yet', () => {
    let state = FIRST
    const walked = [state.at]
    for (let step = 0; step < 4; step += 1) {
      const next = stepFast(state, { type: 'forward' }, TAKEN)
      expect(next.save).toBe(false)
      state = next.state
      walked.push(state.at)
    }
    expect(walked).toEqual(['symbol', 'side', 'entry', 'stop', 'target'])
    expect(stepFast(state, { type: 'forward' }, TAKEN)).toEqual({ state: at('target', { judging: true }), save: false })
  })

  it.each([...ASKED])('stays on «%s» while its answer is refused, says so, and saves nothing', (slide) => {
    const step = stepFast(at(slide), { type: 'forward' }, { ...TAKEN, [slide]: 'why' })
    expect(step).toEqual({ state: at(slide, { said: slide }), save: false })
  })

  it('takes back what was said once he changes the answer, and on the next slide', () => {
    const refused = at('entry', { said: 'entry' })
    expect(stepFast(refused, { type: 'changed' }, TAKEN).state).toEqual(at('entry'))
    expect(stepFast(refused, { type: 'forward' }, TAKEN).state).toEqual(at('stop'))
  })

  it('goes back to the first answer an earlier change refused, rather than saving over it', () => {
    // The side turned over after the stop was typed: the stop is now on the wrong side of the entry.
    expect(stepFast(at('target'), { type: 'forward' }, { ...TAKEN, stop: 'wrong side' })).toEqual({ state: at('stop', { way: 'back', said: 'stop' }), save: false })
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

describe('the checks, once the target is in', () => {
  const judging = at('target', { judging: true })

  it('nothing fails: the risk slide is skipped and the plan is saved', () => {
    expect(stepFast(judging, { type: 'judged', failing: [] }, TAKEN)).toEqual({ state: at('target'), save: true })
  })

  it('one fails: the risk slide opens with that row alone, and nothing is saved', () => {
    expect(stepFast(judging, { type: 'judged', failing: ['S3'] }, TAKEN)).toEqual({ state: at('risk', { rows: ['S3'] }), save: false })
  })

  it('an answer he no longer waits for does nothing: he changed the target meanwhile, or went back', () => {
    const changed = stepFast(judging, { type: 'changed' }, TAKEN).state
    expect(stepFast(changed, { type: 'judged', failing: [] }, TAKEN)).toEqual({ state: at('target'), save: false })
    expect(stepFast(stepFast(judging, { type: 'back' }, TAKEN).state, { type: 'judged', failing: ['S3'] }, TAKEN).state.at).toBe('stop')
  })

  it('a second press while they are asked is the same press', () => {
    expect(stepFast(judging, { type: 'forward' }, TAKEN)).toEqual({ state: judging, save: false })
  })

  it('from the risk slide the plan is saved whatever its rows say — a ✖ warns, the dialog judges (D-769)', () => {
    expect(stepFast(at('risk', { rows: ['S3'] }), { type: 'forward' }, TAKEN).save).toBe(true)
  })

  it('a price pasted is a step on a price slide alone: on the risk slide it saves nothing', () => {
    expect(stepFast(at('entry'), { type: 'pasted' }, TAKEN).state.at).toBe('stop')
    expect(stepFast(at('entry'), { type: 'pasted' }, { ...TAKEN, entry: 'too fine' })).toEqual({ state: at('entry', { said: 'entry' }), save: false })
    const risk = at('risk', { rows: ['S3'] })
    expect(stepFast(risk, { type: 'pasted' }, TAKEN)).toEqual({ state: risk, save: false })
  })

  it('a row stays in its place once fixed, and one that fails since joins after it', () => {
    const rows = ['S3']
    expect(keptRows(rows, [])).toBe(rows)
    expect(keptRows(rows, ['S3'])).toBe(rows)
    expect(keptRows(rows, ['S2', 'S3'])).toEqual(['S3', 'S2'])
  })
})

describe('a step back', () => {
  it('goes one question back, never before the first, and is never refused', () => {
    expect(stepFast(at('target'), { type: 'back' }, { ...TAKEN, target: 'why' }).state).toEqual(at('stop', { way: 'back' }))
    expect(stepFast(FIRST, { type: 'back' }, TAKEN)).toEqual({ state: FIRST, save: false })
    expect(stepFast(at('risk'), { type: 'back' }, TAKEN).state.at).toBe('target')
  })
})

describe('the last press', () => {
  it('is open on the target’s slide with the three prices read, and on the risk slide', () => {
    expect(lastPressOpen('target', READ)).toBe(true)
    expect(lastPressOpen('risk', READ)).toBe(true)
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
    expect(arrowStep('risk', 1)).toBeNull()
  })

  it('↑ and ↓ walk the tiles and stop at their ends; no other key does', () => {
    expect(tileFrom('ArrowDown', 0, 3)).toBe(1)
    expect(tileFrom('ArrowDown', 2, 3)).toBe(2)
    expect(tileFrom('ArrowUp', 0, 3)).toBe(0)
    expect(tileFrom('ArrowLeft', 1, 3)).toBeNull()
  })
})
