import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { formatLots, formatRr } from '../../../risk/format.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { halvesOf } from './halves.ts'
import { PLAN_PARTS_WORDS } from './locale/index.ts'
import styles from './Parts.module.css'

/**
 * **A two-target plan's halves on its card** (PLAN-PARTS-2, D-1236): each one's lots, target and R:R, and the two things that
 * stay his — moving the second half's stop, and a target MetaTrader's chart does not show (§P6). Nothing on a one-target plan.
 */
export function PlanHalves({ card, instruments }: { readonly card: Card; readonly instruments: readonly Instrument[] }) {
  const words = useWords(PLAN_PARTS_WORDS).card
  const risk = useWords(RISK_WORDS)
  const scale = definitionFor(instruments, card.symbol)?.price_scale ?? null
  const halves = halvesOf(card)
  if (halves.length === 0 || scale === null) return null
  return (
    <div data-plan-halves>
      <ul className={styles.halves}>
        {halves.map(({ half, lots, targetScaled, rrHundredths }) => (
          <li key={half} data-plan-half={half}>
            <span className={styles.name}>{words.half[half]}</span>
            <Pair mark={risk.readout.size} value={formatLots(lots)} />
            <Pair mark={risk.position.target} value={formatScaled(targetScaled, scale)} />
            {rrHundredths !== null && <Pair mark={risk.readout.rr} value={formatRr(rrHundredths)} />}
          </li>
        ))}
      </ul>
      <p className={styles.said} dir="auto">{words.stopByHand}</p>
      <p className={styles.said} dir="auto">{words.notDrawn}</p>
    </div>
  )
}

function Pair({ mark, value }: { readonly mark: string; readonly value: string }) {
  return <span className={styles.pair}><span className={styles.mark}>{mark}</span> <bdi dir="ltr" className={styles.figure}>{value}</bdi></span>
}
