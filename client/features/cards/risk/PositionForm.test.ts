import { describe, expect, it } from 'vitest'

import type { Card } from '../../../../shared/schemas/card.ts'
import type { PositionForm } from './PositionForm.tsx'
import {
  blankRiskError,
  positionErrors,
  positionPayload,
  riskOfTheSizeSent,
  shownPosition,
  valuesOf,
} from './positionRules.ts'
import riskEn from './locale/en.ts'
import { resolveSymbol, soleSymbol } from './symbol.ts'
import { parseRiskPctBp } from './format.ts'
import { initialDraft } from './recompute.ts'
import type { RiskDraft } from './types.ts'

/**
 * **What a form sends, and — the part that has already been wrong once — what it must not silently
 * drop.**
 *
 * `positionPayload` decides whether a card carries a position at all. Its first version answered
 * that from the draft: *are any of entry, stop, target or volume filled in?* That question does not
 * mention `direction` or `risk_pct_bp`, and both are things a person can set with no price typed —
 * a dropdown is never "unparseable", so `positionErrors` never objected either. Flip the direction
 * to SHORT, or type `2.00` into Risk %, save with no prices, and both were nulled on the way out
 * with no error and nothing on the card.
 *
 * `data-integrity-reviewer` found it, graded SEVERE, and it is D-097's defect one layer up — the
 * more insidious layer, because there the values were perfectly valid.
 *
 * There was no test for this file at all. There is now.
 */

/** Only the parts `positionPayload` reads. The rest of the form is not its business. */
function form(draft: Partial<RiskDraft>, over: Partial<PositionForm> = {}): PositionForm {
  return {
    draft: { ...initialDraft('LONG'), ...draft },
    symbol: 'XAUUSD',
    hasPosition: true,
    ...over,
  } as PositionForm
}

describe('a card with no position writes no position', () => {
  /**
   * The case the whole gate exists for: *"waiting for London"* must not silently acquire a symbol
   * and a direction he never chose, because a month later that reads as a position he planned.
   */
  it('nulls every column when the position was never touched', () => {
    const payload = positionPayload(form({}, { hasPosition: false }))

    expect(payload).toEqual({
      symbol: null,
      direction: null,
      entry_price_scaled: null,
      stop_price_scaled: null,
      target_price_scaled: null,
      volume_lots_hundredths: null,
      risk_input_mode: null,
      risk_pct_bp: null,
    })
  })
})

describe('the SEVERE: a value set with no price typed must survive', () => {
  /**
   * He flipped the dropdown to SHORT and wrote only prose. That is a decision, and it used to be
   * thrown away because no *price* had been typed.
   */
  it('keeps a direction chosen with no prices at all', () => {
    const payload = positionPayload(form({ direction: 'SHORT' }))

    expect(payload.direction).toBe('SHORT')
    expect(payload.symbol).toBe('XAUUSD')
    expect(payload.entry_price_scaled).toBeNull()
  })

  /** Same shape, other column: `2.00` typed into Risk % before any price. */
  it('keeps a risk percentage typed with no prices at all', () => {
    const payload = positionPayload(form({ riskPctBp: 200 }))

    expect(payload.risk_pct_bp).toBe(200)
    expect(payload.entry_price_scaled).toBeNull()
  })

  /**
   * And the default is not a licence to discard either. 1.00% left untouched on a card he *did*
   * give a position to is still the percentage that card was sized at.
   */
  it('keeps the default percentage on a card that has a position', () => {
    const payload = positionPayload(form({ entryScaled: 439_412, stopScaled: 438_941 }))

    expect(payload.risk_pct_bp).toBe(100)
    expect(payload.entry_price_scaled).toBe(439_412)
    expect(payload.stop_price_scaled).toBe(438_941)
  })
})

describe('a full position goes out whole', () => {
  it('sends every column it was given', () => {
    const payload = positionPayload(
      form({
        direction: 'LONG',
        entryScaled: 439_412,
        stopScaled: 438_941,
        targetScaled: 440_354,
        volumeLotsHundredths: 21,
        riskPctBp: 100,
        riskInputMode: 'PERCENT',
      }),
    )

    expect(payload).toEqual({
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439_412,
      stop_price_scaled: 438_941,
      target_price_scaled: 440_354,
      volume_lots_hundredths: 21,
      risk_input_mode: 'PERCENT',
      risk_pct_bp: 100,
    })
  })

  /**
   * `balance_at_plan_minor` is the server's, written once on create from the balance it derives
   * (D-087). A client-supplied one would be a number the app never computed sitting in the
   * denominator of every percentage that card ever shows — so this payload must not carry it,
   * whichever branch it took.
   */
  it('never sends balance_at_plan_minor, in either branch', () => {
    expect(positionPayload(form({ entryScaled: 439_412 }))).not.toHaveProperty(
      'balance_at_plan_minor',
    )
    expect(positionPayload(form({}, { hasPosition: false }))).not.toHaveProperty(
      'balance_at_plan_minor',
    )
  })
})

/**
 * The guard that keeps an edit of a saved card from stripping the position it arrived with. A card
 * with a direction and no prices is a card with a direction, and fixing a typo in its note must not
 * be what deletes it.
 */
describe('editing a saved card keeps what it came with', () => {
  const saved = (over: Partial<Card>): PositionForm =>
    form(
      {
        direction: over.direction ?? 'LONG',
        entryScaled: over.entry_price_scaled ?? null,
      },
      { hasPosition: true },
    )

  it('still sends the position of a card that had one, with nothing touched', () => {
    expect(saved({ direction: 'SHORT' }).draft.direction).toBe('SHORT')
    expect(positionPayload(saved({ direction: 'SHORT' })).direction).toBe('SHORT')
  })
})

/**
 * **An empty Risk % box is not 0%.** The reducer reads it as zero so the form can keep computing
 * while the number is retyped; at save that zero would be stored as a plan to risk nothing. Found by
 * the absence-as-zero guard (11c′), which flagged the `?? 0` that produces it.
 */
describe('an empty risk box on a plan refuses the save', () => {
  const withRiskText = (riskPct: string, hasPosition = true): PositionForm =>
    form({ riskPctBp: 0 }, { hasPosition, texts: { entry: '', stop: '', target: '', volume: '', riskPct, riskMoney: '' } })

  it('refuses a card with a position and nothing in the box', () => {
    expect(blankRiskError(withRiskText(''))).toHaveProperty('risk_pct_bp')
  })

  it('refuses a box holding only spaces, which is the same nothing', () => {
    expect(blankRiskError(withRiskText('   '))).toHaveProperty('risk_pct_bp')
  })

  it('says nothing about a card with no position — there is no risk to state', () => {
    expect(blankRiskError(withRiskText('', false))).toEqual({})
  })

  it('accepts a zero he actually typed, which is a real answer', () => {
    expect(blankRiskError(withRiskText('0.00'))).toEqual({})
  })

  /**
   * **An emptied Risk amount box does store 0% — through a box that shows it.** The reducer reads the
   * empty money box as zero, writes `riskPctBp = 0`, and the Risk % box re-renders as `0.00` before he
   * saves. A visible zero is a value on screen he can read and correct, so it is not refused; this pins
   * that it is the *percentage* box that carries it, which is what the guard's sanction relies on.
   */
  it('lets a zero through when the Risk % box shows it, as it does after the money box is emptied', () => {
    const cleared = withRiskText('0.00')
    expect(blankRiskError(cleared)).toEqual({})
    expect(positionPayload(cleared).risk_pct_bp).toBe(0)
  })
})

/**
 * **The Symbol box shows what the save writes** (11c″, D-101's twin). A new plan displayed `XAUUSD`
 * and, with no position control touched, saved no symbol. Both directions are pinned, because either
 * one alone could be satisfied by a box that is always blank or always full.
 */
describe('the symbol shown is the symbol written', () => {
  const gold = [{ symbol: 'XAUUSD' }]

  it('shows no symbol on a card with no position, even with an instrument to offer', () => {
    expect(resolveSymbol({ hasPosition: false, chosen: null, instruments: gold }).shown).toBeNull()
  })

  it('still has an instrument to parse against before anything is touched — when it is the only one', () => {
    expect(resolveSymbol({ hasPosition: false, chosen: null, instruments: gold }).working).toBe('XAUUSD')
  })

  it('defaults to the single instrument the moment a position exists', () => {
    expect(resolveSymbol({ hasPosition: true, chosen: null, instruments: gold }).shown).toBe('XAUUSD')
  })

  it('keeps the symbol he chose over the default', () => {
    const two = [{ symbol: 'XAUUSD' }, { symbol: 'EURUSD' }]
    expect(resolveSymbol({ hasPosition: true, chosen: 'EURUSD', instruments: two }).shown).toBe('EURUSD')
  })

  it('shows nothing rather than inventing a symbol when the table has not loaded', () => {
    expect(resolveSymbol({ hasPosition: true, chosen: null, instruments: [] }).shown).toBeNull()
  })

  /**
   * **D-273, D-305: no default once there is a choice.** The table is `ORDER BY symbol`, and `US30` sorts
   * before `XAUUSD` — so `instruments[0]` would have re-priced every new card at an index's multiplier.
   */
  it('picks nothing when there are two instruments and he has chosen neither', () => {
    const two = [{ symbol: 'US30' }, { symbol: 'XAUUSD' }]
    expect(resolveSymbol({ hasPosition: false, chosen: null, instruments: two }).working).toBeNull()
    expect(resolveSymbol({ hasPosition: true, chosen: null, instruments: two }).shown).toBeNull()
  })

  it('takes his pick of the two, whichever sorts first', () => {
    const two = [{ symbol: 'US30' }, { symbol: 'XAUUSD' }]
    expect(resolveSymbol({ hasPosition: true, chosen: 'XAUUSD', instruments: two }).shown).toBe('XAUUSD')
  })

  it('offers a sole instrument only — none for an empty table, none for two', () => {
    expect(soleSymbol([])).toBeNull()
    expect(soleSymbol(gold)).toBe('XAUUSD')
    expect(soleSymbol([{ symbol: 'US30' }, { symbol: 'XAUUSD' }])).toBeNull()
  })

  // INSTR-1 (0027): a definition is one account's, so "sole" is sole on THIS account. Red-proof, against this file alone:
  // `soleSymbol` answering from the list's length without `definitionFor` turned the last line red.
  it('means sole on this account — a list is one account’s own, and one that spans two is refused', () => {
    const fenefx = [{ account_id: 'fenefx', symbol: 'XAUUSD' }]
    const alpari = [{ account_id: 'alpari', symbol: 'US30' }, { account_id: 'alpari', symbol: 'XAUUSD' }]
    expect(soleSymbol(fenefx)).toBe('XAUUSD')
    expect(soleSymbol(alpari)).toBeNull()
    expect(resolveSymbol({ hasPosition: true, chosen: null, instruments: fenefx }).shown).toBe('XAUUSD')
    // Two accounts' rows in one list name no single definition: never a default, and never silently the other broker's.
    expect(() => soleSymbol([...fenefx, ...alpari])).toThrow('spans more than one account')
  })

  it('writes the value it shows', () => {
    const { shown } = resolveSymbol({ hasPosition: true, chosen: null, instruments: gold })
    expect(positionPayload(form({ entryScaled: 439_412 }, { symbol: shown })).symbol).toBe('XAUUSD')
    const none = resolveSymbol({ hasPosition: false, chosen: null, instruments: gold })
    expect(positionPayload(form({}, { symbol: none.shown, hasPosition: false })).symbol).toBeNull()
  })
})

/**
 * **D-120: the boxes show nothing until the card has a position, and then exactly what saves.**
 * `display-vs-record.spec.ts` found both halves in a browser — Direction `LONG` and Risk % `1.00` on
 * screen, `null` in the row — on a words-only plan and on a words-only trade.
 */
describe('the position boxes show what the save writes', () => {
  const seeded = {
    draft: { direction: 'LONG' as const },
    texts: { entry: '', stop: '', target: '', volume: '', riskPct: '1.00', riskMoney: '100.00' },
  }

  it('shows no direction and empty risk boxes on a card with no position', () => {
    const shown = shownPosition(seeded, false)
    expect(shown.direction).toBeNull()
    expect(shown.texts.riskPct).toBe('')
    expect(shown.texts.riskMoney).toBe('')
  })

  it('shows the seeds, unchanged, the moment the card has a position', () => {
    expect(shownPosition(seeded, true)).toEqual({ direction: 'LONG', texts: seeded.texts })
  })

  /**
   * One fixture on both sides, and the shown text parsed rather than assumed — the first cut compared
   * against a hard-coded 100 and a second fixture, and would have stayed green if either drifted
   * (`data-integrity-reviewer`, 11d).
   */
  it('matches what positionPayload writes, in both states', () => {
    for (const has of [false, true]) {
      const position = form({ direction: 'SHORT', riskPctBp: 150 }, { hasPosition: has, texts: { ...seeded.texts, riskPct: '1.50' } })
      const shown = shownPosition(position, has)
      const payload = positionPayload(position)
      expect(shown.direction).toBe(payload.direction)
      expect(parseRiskPctBp(shown.texts.riskPct)).toBe(payload.risk_pct_bp)
    }
  })

  it('drafts an unset direction as an empty box, not as LONG', () => {
    expect(valuesOf(shownPosition(seeded, false).texts, null, null).direction).toBe('')
  })
})

describe('a trade stores the risk of the size it sent', () => {
  const sent = { symbol: 'XAUUSD', entry_price_scaled: 439_412, risk_input_mode: 'PERCENT', risk_pct_bp: 100 } as const

  it('drops the seeded risk when no volume was sent', () => {
    expect(riskOfTheSizeSent({ ...sent, volume_lots_hundredths: null })).toEqual({
      ...sent,
      volume_lots_hundredths: null,
      risk_pct_bp: null,
      risk_input_mode: null,
    })
  })

  it('keeps the risk the typed volume came to', () => {
    const payload = { ...sent, stop_price_scaled: 438_941, volume_lots_hundredths: 4, risk_pct_bp: 42 }
    expect(riskOfTheSizeSent(payload)).toEqual(payload)
  })

  /**
   * **`data-integrity-reviewer`'s SEVERE, 11c″.** A volume being present does not mean the percentage
   * was ever worked out from it: with no stop there is no risk to measure, `applyEdit`'s VOLUME row
   * leaves the percentage where it was — the 1.00% seed — and the read-out correctly shows none. The
   * save used to write that 1.00% anyway. Reachable by clearing a seeded stop on a trade, and by
   * recording the trade from a plan saved without one.
   */
  it('drops the risk when the size was sent but there is no stop to measure it against', () => {
    expect(riskOfTheSizeSent({ ...sent, volume_lots_hundredths: 4, stop_price_scaled: null })).toMatchObject({
      volume_lots_hundredths: 4,
      risk_pct_bp: null,
      risk_input_mode: null,
    })
  })

  it('drops the risk when the size was sent but there is no entry to measure it from', () => {
    expect(
      riskOfTheSizeSent({ ...sent, entry_price_scaled: null, stop_price_scaled: 438_941, volume_lots_hundredths: 4 }),
    ).toMatchObject({ risk_pct_bp: null, risk_input_mode: null })
  })

  it('leaves a card with no position exactly as it was', () => {
    const none = { symbol: null, volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null }
    expect(riskOfTheSizeSent(none)).toEqual(none)
  })
})

/**
 * **A price with no instrument is neither parsed nor refused against a guessed scale** (D-305). This
 * read `position.instrument?.price_scale ?? 100` — gold's scale, standing in for "unknown" — and was
 * dead code only while a default instrument always existed.
 */
describe('no instrument, no price refusal', () => {
  const texts = { entry: '51550.9', stop: '51500.95', target: '', volume: '', riskPct: '1.00', riskMoney: '' }

  it('refuses nothing about a price when no symbol is chosen', () => {
    // Three decimals: refused at every scale this journal holds, gold's guessed 100 included — so a
    // pass here means "not refused at all", not "refused at a scale that happened to accept it".
    const unscaled = { ...texts, entry: '51550.905', stop: '51500.905' }
    const errors = positionErrors(form({}, { instrument: null, texts: unscaled }), riskEn.refuse)
    expect(errors).not.toHaveProperty('entry_price_scaled')
    expect(errors).not.toHaveProperty('stop_price_scaled')
  })

  it('refuses at the chosen instrument’s own scale once there is one', () => {
    const us30 = { symbol: 'US30', price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1 }
    const errors = positionErrors(form({}, { instrument: us30, texts } as Partial<PositionForm>), riskEn.refuse)
    expect(errors).not.toHaveProperty('entry_price_scaled')
    // Two decimals on a one-decimal instrument: refused at US30's scale, which `?? 100` would have accepted.
    expect(errors).toHaveProperty('stop_price_scaled')
  })
})

/**
 * **A restored draft's prices waiting for their scale refuse the save** (`data-integrity-reviewer`, day 22).
 * Restored before the instruments arrived, they could not be parsed; saving then would write the card
 * without them. Form-level, because with no instruments loaded there is no price box to put it beside.
 */
describe('prices waiting for a scale', () => {
  const texts = { entry: '', stop: '', target: '', volume: '', riskPct: '1.00', riskMoney: '' }

  it('refuses the save, at form level, while they wait', () => {
    const errors = positionErrors(form({}, { instrument: null, texts, pricesAwaitingScale: true }), riskEn.refuse)
    expect(errors).toEqual({ '': 'Pick a symbol first — the price format depends on it.' })
  })

  it('says nothing once they have been parsed', () => {
    expect(positionErrors(form({}, { instrument: null, texts, pricesAwaitingScale: false }), riskEn.refuse)).toEqual({})
  })
})
