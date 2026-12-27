import { useState } from 'react'

import { lotsRule } from '../../../../../../shared/plan-outside/lots-rule.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import { HUNDREDTHS_SCALE } from '../../../risk/format.ts'
import type { PositionForm } from '../../../risk/PositionForm.tsx'
import type { CardSeed } from '../../types.ts'
import type { TargetTwo } from '../parts/useTargetTwo.ts'
import { journalLots, standingDefault, stepOf, type LotsSaid } from './blockLots.ts'

/** Its key in the form's draft: the size is still the rule's, or his. */
const DRAFT_KEY = 'outsideSize'

export interface BlockLotsForm {
  readonly position: PositionForm
  readonly two: TargetTwo
  /** Null on any form but one a block opened, and on one he moved to another symbol. */
  readonly said: LotsSaid | null
  readonly draftValues: Record<string, string>
  readonly baselineValues: Record<string, string>
  readonly restore: (values: Readonly<Record<string, string | undefined>>) => void
}

/**
 * **The size of a plan a block opened, kept under R3 until he touches it** (SCAN-2, D-1267) — `blockLots.ts` over the position and
 * the second target. A price he moves or a new ceiling is judged again on the spot; the first size, percent, sum or half he types
 * is his, and from then on the form is any other plan form. Another symbol than the block's: the rule is over there. A change of
 * symbol empties the size he typed, so back on the block's symbol the size is the rule's again.
 */
export function useBlockLots(seed: CardSeed | undefined, position: PositionForm, two: TargetTwo): BlockLotsForm {
  const terms = seed?.outsideTerms
  const [his, setHis] = useState(false)
  const [standing, setStanding] = useState(position.riskDefault)
  const { instrument, draft, symbol } = position
  const second = seed?.target2_price_scaled ?? null
  const on = terms !== undefined && instrument !== null && symbol !== null && symbol === seed?.symbol
  const at = standingDefault(standing, position.riskDefault)
  if (on && at !== standing && !sameSize(at, standing)) setStanding(at) // React's "adjust state while rendering"

  // A kept draft comes back holding the ceiling's lots before the ceiling is read again: they are the journal's until it is.
  const journal = !on ? null : position.atDefault && at.ceiling === undefined ? draft.volumeLotsHundredths : journalLots(at, draft, instrument, position.balanceMinor)
  const answer = on ? lotsRule(terms.lots, journal, instrument, second !== null) : null
  // Not while a restored draft's prices wait for their scale: they are not on the form yet.
  if (answer !== null && !his && !position.pricesAwaitingScale) {
    const step = stepOf(answer, { proposes: at.bp !== null, atDefault: position.atDefault, canFollow: position.riskDefault.ceiling !== undefined, lots: draft.volumeLotsHundredths })
    if (step.to === 'JOURNAL') position.toCeiling()
    if (step.to === 'LOTS') position.setText('volume', formatScaled(step.lots, HUNDREDTHS_SCALE))
    if (second !== null && answer.total !== null) {
      const first = answer.first
      if (first === null ? two.open : !two.open || two.columns().part1_lots_hundredths !== first) two.hold({ symbol, part1: first === null ? null : formatScaled(first, HUNDREDTHS_SCALE), open: first !== null })
    }
  }

  const taken = (): void => { if (terms !== undefined) setHis(true) }
  const values = terms === undefined ? {} : { [DRAFT_KEY]: his ? 'his' : 'block' }
  const [baselineValues] = useState(values)
  return {
    position: terms === undefined ? position : { ...position, setText: (field, text) => { if (field === 'volume' || field === 'riskPct' || field === 'riskMoney') taken(); position.setText(field, text) }, setSymbol: (next) => { if (next !== symbol) setHis(false); position.setSymbol(next) } },
    two: terms === undefined ? two : { ...two, add: () => { taken(); two.add() }, remove: () => { taken(); two.remove() }, setPart1: (text) => { taken(); two.setPart1(text) } },
    said: answer === null || terms === undefined ? null : {
      block: terms.lots === null ? null : terms.lots.first === null ? [terms.lots.total] : [terms.lots.first, terms.lots.total - terms.lots.first],
      journal, applied: his ? 'HIS' : (answer.by ?? 'NONE'), unused: !his && answer.tooSmall ? second : null,
    },
    draftValues: values, baselineValues,
    restore: (kept) => { setHis(kept[DRAFT_KEY] === 'his') },
  }
}

const sameSize = (a: PositionForm['riskDefault'], b: PositionForm['riskDefault']): boolean =>
  a.bp === b.bp && a.symbol === b.symbol && (a.ceiling === undefined) === (b.ceiling === undefined) && a.ceiling?.budgetMinor === b.ceiling?.budgetMinor
