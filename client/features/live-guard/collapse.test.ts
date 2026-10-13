import { describe, expect, it } from 'vitest'

import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { ltr, sentence } from '../../app/locale/isolate.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { alertNotes, alertText } from './alertText.ts'
import { collapseRepeats, sameAs, textOfNode, type RepeatKey } from './collapse.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'

/**
 * **Consecutive repeats of one alert are one row on screen — and every row is still there** (PLAN-1 item 9).
 *
 * The first case is the one he reported: FeneFX, 2026-10-12, R13a every minute from 22:21 to 22:25, the sentence the
 * same each time while the money his stops secured moved under it.
 *
 * Red-proofs, each a mutation of `collapse.ts` run against this file alone, each red: a row that stands alone folded
 * into the run before it; the row after it folded into it; a repeat dropped instead of kept in its run; rows compared
 * by less than the whole of what they say; an element's text not read (a Farsi sentence's figures).
 */
const en = wordsFor(LIVE_GUARD_WORDS, 'en')
const fa = wordsFor(LIVE_GUARD_WORDS, 'fa')

let serial = 0
const alert = (rule: string, minute: string, measured: Measured, more: Partial<AlertEvent> = {}): AlertEvent => ({
  id: `5b7f0c1e-9a3d-4f61-8e2a-${String((serial += 1)).padStart(12, '0')}`, account_id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', rule, level: 2, subject: '', step: serial,
  broker_day: '2026-10-12', broker_time: `2026-10-12T21:${minute}:00`, day: '2026-10-12', occurred_at: `2026-10-12T22:${minute}:00+03:30`, measured, ...more,
})
/** The strip's own key: the rule, its level, and the words on screen — and an unsent alert stands alone. */
const keyOf = (words: typeof en, unsent: ReadonlySet<string> = new Set()) => (row: AlertEvent): RepeatKey => ({
  same: sameAs(row.rule, row.level, textOfNode(alertText(row, words, 'USD')), textOfNode(alertNotes(row, words, 'USD'))),
  standsAlone: unsent.has(row.id),
})
const shape = (runs: readonly (readonly AlertEvent[])[]): string[] => runs.map((run) => `${run[0]?.rule ?? ''}×${String(run.length)}`)

/** His five: the lock's level is 1,000.00 throughout; what his stops secure creeps up and never reaches it. */
const lock = (minute: string, secured_minor: number): AlertEvent => alert('R13a', minute, { secured_minor, lock_level_minor: 100_000, open_positions: 1 })
const FIVE = [lock('21', 61_200), lock('22', 61_950), lock('23', 62_400), lock('24', 62_400), lock('25', 63_100)]

describe('collapseRepeats', () => {
  it('shows R13a at 22:21, :22, :23, :24 and :25 as one run of five, first to last, with every row in it', () => {
    const runs = collapseRepeats(FIVE, keyOf(en))
    expect(shape(runs)).toEqual(['R13a×5'])
    expect(runs[0]).toEqual(FIVE)
    expect([runs[0]?.[0]?.occurred_at.slice(11, 16), runs[0]?.at(-1)?.occurred_at.slice(11, 16)]).toEqual(['22:21', '22:25'])
    // The figures under the sentence differed; the sentence did not. That is what made them one message.
    expect(new Set(FIVE.map((row) => row.measured.secured_minor)).size).toBe(4)
    expect(new Set(FIVE.map((row) => textOfNode(alertText(row, en, 'USD')))).size).toBe(1)
  })

  it('folds them the same way in Farsi: the sentence is compared in the language it is shown in', () => {
    expect(shape(collapseRepeats(FIVE, keyOf(fa)))).toEqual(['R13a×5'])
  })

  it('keeps a row per firing when the sentence itself changes: R3 at 2 min, 3 min, 4 min', () => {
    const noStop = [120, 180, 240].map((seconds, index) => alert('R3', `3${String(index)}`, { symbol: 'XAUUSD', volume_lots_hundredths: 10, seconds_without_stop: seconds }))
    expect(shape(collapseRepeats(noStop, keyOf(en)))).toEqual(['R3×1', 'R3×1', 'R3×1'])
  })

  it('folds consecutive repeats only: another alert between two runs keeps them apart, and is not moved', () => {
    const widened = alert('R16', '23', { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500 }, { level: 3 })
    const rows = [FIVE[0], FIVE[1], widened, FIVE[2], FIVE[3], FIVE[4]] as AlertEvent[]
    const runs = collapseRepeats(rows, keyOf(en))
    expect(shape(runs)).toEqual(['R13a×2', 'R16×1', 'R13a×3'])
    expect(runs.flat()).toEqual(rows)
  })

  it('never folds away an alert that did not reach his phone: it ends the run before it and begins none', () => {
    const unsent = new Set([FIVE[2]?.id ?? ''])
    const runs = collapseRepeats(FIVE, keyOf(en, unsent))
    expect(shape(runs)).toEqual(['R13a×2', 'R13a×1', 'R13a×2'])
    expect(runs[1]).toEqual([FIVE[2]])
  })

  it('keeps the same sentence at another level, and another rule with the same words, as rows of their own', () => {
    const louder = lock('26', 63_100)
    expect(shape(collapseRepeats([...FIVE, { ...louder, level: 3 }], keyOf(en)))).toEqual(['R13a×5', 'R13a×1'])
    const sameWords = (row: AlertEvent): RepeatKey => ({ same: sameAs(row.rule, row.level, 'the same words'), standsAlone: false })
    expect(shape(collapseRepeats([FIVE[0], alert('R13b', '22', {}), FIVE[1]] as AlertEvent[], sameWords))).toEqual(['R13a×1', 'R13b×1', 'R13a×1'])
  })

  it('tells two sentences apart by a note after them: the same budget line, halved or not', () => {
    const day = (minute: string, halved: number): AlertEvent => alert('R15', minute, { budget_minor: 200_000, halved_by_drawdown: halved }, { level: 1 })
    expect(shape(collapseRepeats([day('01', 0), day('02', 1)], keyOf(en)))).toEqual(['R15×1', 'R15×1'])
    expect(shape(collapseRepeats([day('01', 1), day('02', 1)], keyOf(en)))).toEqual(['R15×2'])
  })

  it('is nothing for no rows, and one run of one for one row', () => {
    expect(collapseRepeats([], keyOf(en))).toEqual([])
    expect(collapseRepeats([FIVE[0] as AlertEvent], keyOf(en))).toEqual([[FIVE[0]]])
  })
})

describe('textOfNode', () => {
  it('reads a sentence as the words and figures a person sees, whatever it is built from', () => {
    expect(textOfNode('Risk 190.50 USD')).toBe('Risk 190.50 USD')
    expect(textOfNode(sentence('ریسک ', ltr('190.50 USD'), ' است.'))).toBe('ریسک 190.50 USD است.')
    expect(textOfNode([sentence('a', ltr('1')), ' ', 'b', 2])).toBe('a1 b2')
    expect(textOfNode(null)).toBe('')
    expect(textOfNode(false)).toBe('')
  })
})
