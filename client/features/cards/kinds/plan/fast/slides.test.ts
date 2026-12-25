import { describe, expect, it } from 'vitest'

import { arrowStep, ASKED, atEdge, FIRST, keptRows, lastPressOpen, OPTIONAL, refusedOf, resumeAt, SIDE_PICKED, stepFast, tileFrom, type FastState, type Refused } from './slides.ts'

/**
 * **What a step of «پلن سریع» does** (FAST-PLAN-1, D-1213) — the owner's brief of 2026-12-17 and his additions, each a case: a value the
 * field refuses never advances and is said; nothing is skipped; the risk slide opens only for a check that fails (D-1214);
 * the last three may be passed empty, and the last press is open on them alone (slides 7–9, D-1229).
 *
 * Red-proofs, each against this file alone: a refused answer advancing; the last press open before the optional slides, or on one
 * with no target; an empty last slide saving by itself; a filled one not; a refusal on an optional slide saved over; a later answer refused by an earlier change saved over; an
 * arrow saving from the last slide; «چرا» walked as if it ran left to right; a stop on the wrong side taken; the risk slide shown with nothing failing, and skipped with a failing row; a figure pasted
 * on it saving the plan; a check's answer taken after he changed the plan.
 */
const TAKEN: Refused = { symbol: null, side: null, entry: null, stop: null, target: null, risk: null, cancel: null, expiry: null, invalidation: null }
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

  it.each([...ASKED, 'risk', ...OPTIONAL] as const)('stays on «%s» while its answer is refused, says so, and saves nothing', (slide) => {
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
    expect(refusedOf(none, {}, WORDS)).toEqual({ symbol: 'pick a symbol', side: 'press a side', entry: 'enter the price', stop: 'enter the price', target: 'enter the price', risk: null, cancel: null, expiry: null, invalidation: null })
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

  it('nothing fails: the risk slide is skipped, and the first optional slide opens — nothing is saved', () => {
    expect(stepFast({ ...judging, rows: ['S3'] }, { type: 'judged', failing: [] }, TAKEN)).toEqual({ state: at('cancel'), save: false })
  })

  it('a risk box that does not read opens the risk slide too, and says so', () => {
    expect(stepFast(judging, { type: 'judged', failing: [] }, { ...TAKEN, risk: 'blank' })).toEqual({ state: at('risk', { said: 'risk' }), save: false })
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

  it('the risk slide is left whatever its rows say — a ✖ warns, the dialog judges (D-769) — and saves nothing', () => {
    expect(stepFast(at('risk', { rows: ['S3'] }), { type: 'forward' }, TAKEN)).toEqual({ state: at('cancel', { rows: ['S3'] }), save: false })
  })

  it('a figure pasted is a step on a slide of one box alone: on the others it only takes back what was said', () => {
    expect(stepFast(at('entry'), { type: 'pasted' }, TAKEN).state.at).toBe('stop')
    expect(stepFast(at('entry'), { type: 'pasted' }, { ...TAKEN, entry: 'too fine' })).toEqual({ state: at('entry', { said: 'entry' }), save: false })
    expect(stepFast(at('expiry'), { type: 'pasted' }, TAKEN).state.at).toBe('invalidation')
    for (const slide of ['risk', 'cancel', 'invalidation'] as const) expect(stepFast(at(slide, { said: slide }), { type: 'pasted' }, TAKEN, true), slide).toEqual({ state: at(slide), save: false })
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
    expect(stepFast(at('invalidation'), { type: 'back' }, TAKEN).state.at).toBe('expiry')
  })

  it('from the first optional slide, to the risk slide if it was shown, else to the target', () => {
    expect(stepFast(at('cancel', { rows: ['S3'] }), { type: 'back' }, TAKEN).state.at).toBe('risk')
    expect(stepFast(at('cancel'), { type: 'back' }, TAKEN).state.at).toBe('target')
  })
})

describe('the three optional slides', () => {
  it('are passed empty one after another, saving nothing', () => {
    expect(stepFast(at('cancel'), { type: 'forward' }, TAKEN)).toEqual({ state: at('expiry'), save: false })
    expect(stepFast(at('expiry'), { type: 'forward' }, TAKEN)).toEqual({ state: at('invalidation'), save: false })
  })

  it('the last one, empty, goes nowhere by itself; filled, a step forward ends the slides', () => {
    expect(stepFast(at('invalidation'), { type: 'forward' }, TAKEN)).toEqual({ state: at('invalidation'), save: false })
    expect(stepFast(at('invalidation'), { type: 'forward' }, TAKEN, true)).toEqual({ state: at('invalidation'), save: true })
  })

  it('the last press ends them from any of the three, and from no other slide', () => {
    for (const slide of OPTIONAL) expect(stepFast(at(slide), { type: 'send' }, TAKEN), slide).toEqual({ state: at(slide), save: true })
    for (const slide of [...ASKED, 'risk'] as const) expect(stepFast(at(slide), { type: 'send' }, TAKEN), slide).toEqual({ state: at(slide), save: false })
  })

  it('an answer refused anywhere is shown on its slide instead of saved over', () => {
    expect(stepFast(at('cancel'), { type: 'send' }, { ...TAKEN, cancel: 'a reason needs its level' })).toEqual({ state: at('cancel', { said: 'cancel' }), save: false })
    expect(stepFast(at('invalidation'), { type: 'forward' }, { ...TAKEN, expiry: 'HH:MM' }, true)).toEqual({ state: at('expiry', { way: 'back', said: 'expiry' }), save: false })
    expect(stepFast(at('expiry'), { type: 'send' }, { ...TAKEN, risk: 'blank' }).state).toEqual(at('risk', { way: 'back', said: 'risk' }))
  })

  it('each is refused in the box’s own words, by its own columns', () => {
    const words = { noSymbol: '', noSide: '', enterPrice: '', stopSide: '' }
    const answers = { symbol: 'XAUUSD', sidePicked: true, direction: 'SHORT', ...READ } as const
    expect(refusedOf(answers, { structural_cancel_reason: 'a', plan_expiry_broker_minute: 'b', invalidation_level_scaled: 'c', risk_pct_bp: 'd' }, words)).toEqual({ ...TAKEN, cancel: 'a', expiry: 'b', invalidation: 'c', risk: 'd' })
    expect(refusedOf(answers, { structural_cancel_price_scaled: 'a', invalidation_kind: 'c', volume_lots_hundredths: 'd' }, words)).toEqual({ ...TAKEN, cancel: 'a', invalidation: 'c', risk: 'd' })
  })
})

describe('the last press', () => {
  it('is open on the three optional slides with the three prices read', () => {
    for (const slide of OPTIONAL) expect(lastPressOpen(slide, READ), slide).toBe(true)
  })

  it('is shut on every slide before them, the 1R target already in the box or not', () => {
    for (const slide of [...ASKED, 'risk'] as const) expect(lastPressOpen(slide, READ), slide).toBe(false)
  })

  it.each(['entryScaled', 'stopScaled', 'targetScaled'] as const)('is shut while %s does not read', (price) => {
    expect(lastPressOpen('cancel', { ...READ, [price]: null })).toBe(false)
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

  it('turn over in words that run right to left: «چرا» in Persian starts on the right', () => {
    const start = { start: 0, end: 0, length: 6 }
    expect(atEdge('ArrowRight', start, 'rtl')).toBe(true)
    expect(atEdge('ArrowLeft', start, 'rtl')).toBe(false)
    expect(atEdge('ArrowLeft', { start: 6, end: 6, length: 6 }, 'rtl')).toBe(true)
  })

  it('← and → walk every slide and never save: forward from the last one does nothing', () => {
    const walk = [...ASKED, 'risk', ...OPTIONAL] as const
    expect(walk.map((slide) => arrowStep(slide, 1)?.type ?? null)).toEqual([...walk.slice(0, -1).map(() => 'forward'), null])
    expect(walk.map((slide) => arrowStep(slide, -1)?.type)).toEqual(walk.map(() => 'back'))
  })

  it('↑ and ↓ walk the tiles and stop at their ends; no other key does', () => {
    expect(tileFrom('ArrowDown', 0, 3)).toBe(1)
    expect(tileFrom('ArrowDown', 2, 3)).toBe(2)
    expect(tileFrom('ArrowUp', 0, 3)).toBe(0)
    expect(tileFrom('ArrowLeft', 1, 3)).toBeNull()
  })
})
