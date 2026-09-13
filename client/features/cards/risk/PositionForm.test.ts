import { describe, expect, it } from 'vitest'

import type { Card } from '../../../../shared/schemas/card.ts'
import { blankRiskError, positionPayload, riskOfTheSizeSent, type PositionForm } from './PositionForm.tsx'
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
    const payload = { ...sent, volume_lots_hundredths: 4, risk_pct_bp: 42 }
    expect(riskOfTheSizeSent(payload)).toEqual(payload)
  })

  it('leaves a card with no position exactly as it was', () => {
    const none = { symbol: null, volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null }
    expect(riskOfTheSizeSent(none)).toEqual(none)
  })
})
