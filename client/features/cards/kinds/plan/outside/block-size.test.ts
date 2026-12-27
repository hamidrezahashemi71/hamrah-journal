import { createElement, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { newRiskDefault, type ProposedCeiling } from '../../../risk/defaultRisk.ts'
import { usePositionForm } from '../../../risk/PositionForm.tsx'
import type { CardSeed } from '../../types.ts'
import { useTargetTwo } from '../parts/useTargetTwo.ts'
import { openedOnBlock } from './blockLots.ts'
import { useBlockLots, type BlockLotsForm } from './useBlockLots.ts'

/**
 * **R3 while the form stands open** (SCAN-2, D-1267) — the hooks themselves, a step a render as his presses come. The balance 10,000.00;
 * a 5.00 stop on gold is 500.00 a lot, so a ceiling of 50.00 is 0.10 lots, and 1.00 % is 0.20.
 *
 * Red-proofs, this file alone: a change of symbol leaving the size his; a kept draft's lots judged against 1.00 % before the ceiling is read.
 */
const GOLD = { symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: null } as unknown as Instrument
const SPX = { ...GOLD, symbol: 'SPX500' }
const BALANCE = 1_000_000
const sized = (hundredths: number): ProposedCeiling => ({ state: 'SIZED', money_minor: hundredths * 500 })
const blockOf = (total: number, first: number | null): CardSeed => ({
  symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 361_100, stop_price_scaled: 361_600, target_price_scaled: 360_600, target2_price_scaled: first === null ? null : 360_100,
  outsideTerms: { lots: { total, first }, expiryDay: null, brokerOffsetSeconds: null },
})

interface Step { readonly ceiling?: ProposedCeiling | null; readonly press?: (form: BlockLotsForm) => void }

/** The form after these steps, each its own render: what a save would send of the size. */
function after(seed: CardSeed, steps: readonly Step[]) {
  let last: BlockLotsForm | undefined
  const Probe = (): null => {
    // Three passes a step: what a press or a ceiling starts has settled before the next one comes.
    const [pass, setPass] = useState(0)
    const at = Math.floor(pass / 3)
    const ceiling = steps.slice(0, at + 1).findLast((step) => step.ceiling !== undefined)?.ceiling ?? null
    const ceilingOf = (): ProposedCeiling | null => ceiling
    const [opened] = useState(() => openedOnBlock(seed, GOLD, newRiskDefault(GOLD, 100, ceilingOf, BALANCE), BALANCE))
    const typed = usePositionForm({ card: undefined, seed: opened.seed, instruments: [GOLD, SPX], balanceMinor: BALANCE, accountRiskBp: 100, ceilingOf })
    const form = useBlockLots(seed, typed, useTargetTwo(typed, opened.parts, opened.oneTarget))
    if (at < steps.length) setPass(pass + 1)
    if (pass % 3 === 0) steps[at]?.press?.(form)
    last = form
    return null
  }
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(Probe)))
  if (last === undefined) throw new Error('the form was not drawn')
  return { lots: last.position.draft.volumeLotsHundredths, box: last.position.texts.volume, first: last.two.columns().part1_lots_hundredths, applied: last.said?.applied, journal: last.said?.journal, draft: { ...last.position.draftValues, ...last.two.draftValues, ...last.draftValues } }
}
const press = (act: (form: BlockLotsForm) => void): Step => ({ press: act })
const text = (field: 'entry' | 'stop' | 'target' | 'volume', value: string): Step => press((form) => { form.position.setText(field, value) })

describe('the size of a block’s form', () => {
  it('follows a ceiling that arrives late, is lowered, and is lost', () => {
    const block = blockOf(16, 10)
    expect(after(block, [{ ceiling: null }])).toMatchObject({ lots: 16, first: 10, applied: 'BLOCK' })
    expect(after(block, [{ ceiling: null }, { ceiling: sized(10) }])).toMatchObject({ lots: 10, first: 7, applied: 'JOURNAL', journal: 10 })
    expect(after(block, [{ ceiling: sized(10) }, { ceiling: null }])).toMatchObject({ lots: 10, first: 7, applied: 'JOURNAL', journal: 10 })
    expect(after(block, [{ ceiling: sized(10) }, { ceiling: sized(40) }])).toMatchObject({ lots: 16, first: 10, applied: 'BLOCK' })
  })

  it('is judged again at a price he moves, and is his from the first size he types', () => {
    const block = blockOf(16, null)
    expect(after(block, [{ ceiling: sized(20) }, text('stop', '3621.00')])).toMatchObject({ lots: 10, applied: 'JOURNAL' }) // a 10.00 stop
    expect(after(block, [{ ceiling: sized(20) }, text('volume', '0.30'), { ceiling: sized(10) }])).toMatchObject({ lots: 30, applied: 'HIS' })
  })

  it('another symbol and back: what he typed is gone, so the block’s lots hold again — and its halves', () => {
    const back = [{ ceiling: sized(40) }, text('volume', '0.15'), press((form) => { form.position.setSymbol('SPX500') }), press((form) => { form.position.setSymbol('XAUUSD') }), text('entry', '3611.00'), text('stop', '3616.00')]
    const now = after(blockOf(20, 12), back)
    expect(now).toMatchObject({ lots: 20, first: 12, applied: 'BLOCK' })
    expect(now.box).toBe('0.20')
  })

  it('a kept draft of the ceiling’s lots stays at them until the ceiling is read again, its halves with it', () => {
    const block = blockOf(40, 20)
    const kept = after(block, [{ ceiling: sized(10) }])
    expect(kept).toMatchObject({ lots: 10, first: 5 })
    const restore = press((form) => { form.position.restoreFromDraft(kept.draft); form.two.restore(kept.draft); form.restore(kept.draft) })
    expect(after(block, [{ ceiling: null }, restore])).toMatchObject({ lots: 10, first: 5, applied: 'JOURNAL', journal: 10 })
    expect(after(block, [{ ceiling: null }, restore, { ceiling: sized(6) }])).toMatchObject({ lots: 6, first: 3, applied: 'JOURNAL', journal: 6 })
  })
})
