import { describe, expect, it } from 'vitest'

import type { InstrumentSpec } from '../../../../shared/risk.ts'
import { applyEdit, derive, initialDraft, settleMoneyRequest, type RiskContext } from './recompute.ts'
import { draftFromTexts } from './draftFrom.ts'
import { shownTextsOf, textsFor } from './texts.ts'

/**
 * **The boxes hold what he asked for; the read-out is the only place reality is reported.** 11d, A4.
 *
 * The owner's browser pass, at an account of 19,900 with a 10.00 stop: `RISK % 1.00` beside
 * `RISK AMOUNT 190.00` — two editable boxes with identical styling contradicting each other, because
 * 190 is 0.95% of 19,900, not 1.00%. The money box was showing the realised risk, and a box he can type
 * in that silently holds a number he did not ask for is the pattern this project keeps getting wrong.
 *
 * Every expected value is worked by hand below (SPEC.md §6).
 */
const XAUUSD: InstrumentSpec = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const AT_19_900: RiskContext = { instrument: XAUUSD, balanceMinor: 1_990_000 }
const AT_10_000: RiskContext = { instrument: XAUUSD, balanceMinor: 1_000_000 }
const ENTRY = 439_412 // 4394.12

describe('the Risk amount box holds the request', () => {
  /**
   * The screenshot, by hand:
   *
   *   request = 1.00% of 19,900.00                                  = 199.00
   *   volume  = floor(19,900 × 100 × 100 / (1,000 × 10,000))        = floor(19.9) = 0.19 lot
   *   risk    = 1,000 × 19 × 10,000 / (100 × 100)                   = 190.00
   *   of acct = round(19,000 × 10,000 / 1,990,000) = round(95.48)   = 95 bp = 0.95%
   */
  it('reads 199.00 at 19,900 with a 10.00 stop, while the read-out reports 190.00 and 0.95%', () => {
    let draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, AT_19_900)
    draft = applyEdit(draft, { field: 'STOP', stopScaled: 438_412 }, AT_19_900)

    const texts = textsFor(draft, XAUUSD.price_scale, AT_19_900)
    expect(texts.riskPct).toBe('1.00')
    expect(texts.riskMoney).toBe('199.00')
    expect(texts.volume).toBe('0.19')
    expect(derive(draft, AT_19_900)).toMatchObject({ riskActualMinor: 19_000, riskActualPctBp: 95 })
  })

  /** A request exists before there is a stop to size it against — 1.00% of 10,000.00 is 100.00. */
  it('shows the request before any price is typed', () => {
    expect(textsFor(initialDraft('LONG'), XAUUSD.price_scale, AT_10_000).riskMoney).toBe('100.00')
  })

  /**
   * **Money that is not a whole basis point settles when he leaves the box** — the owner's ruling on
   * A1's fifth finding. At 10,000.00 with a 10.00 stop, each 0.01 lot risks 10.00:
   *
   *   typed      159.99 → volume floor(15,999 × 100 × 100 / (1,000 × 10,000)) = floor(15.999) = 0.15 lot
   *   recorded   round(15,999 × 10,000 / 1,000,000) = round(159.99)          = 160 bp = 1.60%
   *   settled    1.60% of 10,000.00 = 160.00 → volume 16,000 / 1,000         = 0.16 lot
   *
   * The size is chosen deliberately to cross a lot step, so a settle that forgot to resize would show.
   */
  it('settles 159.99 to 160.00 and the size to 0.16 lot, keeping the mode', () => {
    let draft = applyEdit(initialDraft('LONG'), { field: 'ENTRY', entryScaled: ENTRY }, AT_10_000)
    draft = applyEdit(draft, { field: 'STOP', stopScaled: 438_412 }, AT_10_000)
    draft = applyEdit(draft, { field: 'RISK_MONEY', riskMinor: 15_999 }, AT_10_000)
    expect(draft.volumeLotsHundredths).toBe(15)
    expect(draft.riskPctBp).toBe(160)

    const settled = settleMoneyRequest(draft, AT_10_000)
    expect(settled.volumeLotsHundredths).toBe(16)
    expect(settled.riskInputMode).toBe('MONEY')
    expect(textsFor(settled, XAUUSD.price_scale, AT_10_000)).toMatchObject({ riskMoney: '160.00', riskPct: '1.60', volume: '0.16' })
  })

  /** A percentage of an unknown balance is not an amount of money, and zero would be a lie (D-102). */
  it('is empty while the balance is unknown', () => {
    const unknown: RiskContext = { instrument: XAUUSD, balanceMinor: null }
    expect(textsFor(initialDraft('LONG'), XAUUSD.price_scale, unknown).riskMoney).toBe('')
  })
})

/**
 * **No scale, no prices on screen — and they appear when the scale does** (D-305). Before day 22 a
 * missing instrument was formatted at a guessed `100`, which is gold's scale and nobody else's.
 */
describe('the prices wait for their scale', () => {
  const US30: InstrumentSpec = { price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1 }
  const saved = { ...initialDraft('LONG'), entryScaled: 515_509, stopScaled: 515_009 } // 51550.9 / 51500.9

  it('shows no price at all with no scale, rather than one read at gold’s', () => {
    expect(textsFor(saved, null, null)).toMatchObject({ entry: '', stop: '', target: '' })
  })

  it('derives the boxes at this render’s scale until he has typed — so a card opened early fills in', () => {
    const opened = textsFor(saved, null, null)
    const later = { instrument: US30, balanceMinor: 1_000_000 }
    const shown = shownTextsOf({ texts: opened, owned: 'NONE', moneyTyped: false, draft: saved, scale: 10, context: later })
    expect(shown).toMatchObject({ entry: '51550.9', stop: '51500.9' })
  })

  it('keeps his own text once he has typed', () => {
    const his = { ...textsFor(saved, 10, null), entry: '51550.' }
    const shown = shownTextsOf({ texts: his, owned: 'ALL', moneyTyped: false, draft: saved, scale: 10, context: null })
    expect(shown.entry).toBe('51550.')
  })

  /**
   * `data-integrity-reviewer`, day 22: a Risk % typed before the table arrived used to capture the price
   * boxes as blank for good, while the draft still held the card's prices. Owning the risk boxes leaves
   * the prices the draft's, so they appear with the scale.
   */
  it('keeps the prices the draft’s when he has typed only in a risk box', () => {
    const his = { ...textsFor(saved, null, null), riskPct: '2' }
    const shown = shownTextsOf({ texts: his, owned: 'RISK', moneyTyped: false, draft: saved, scale: 10, context: null })
    expect(shown).toMatchObject({ riskPct: '2', entry: '51550.9', stop: '51500.9' })
  })

  it('parses no restored price when the restored symbol has no row', () => {
    const texts = { entry: '51550.9', stop: '', target: '', volume: '', riskPct: '', riskMoney: '' }
    expect(draftFromTexts(texts, 'LONG', null).entryScaled).toBeNull()
    expect(draftFromTexts(texts, 'LONG', 10).entryScaled).toBe(515_509)
  })
})

describe('a balance with no instrument', () => {
  /** `display-vs-record.spec.ts`, day 22: the box was blank beside a row holding the request. */
  it('still shows the request in money — 1.00% of 10,000.00 is 100.00 — with the prices empty', () => {
    expect(textsFor(initialDraft('LONG'), null, { balanceMinor: 1_000_000 })).toMatchObject({ riskMoney: '100.00', entry: '' })
  })
})
