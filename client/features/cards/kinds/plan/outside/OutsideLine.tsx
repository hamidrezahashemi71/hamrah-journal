import { ageMinutes, isStale, STALE_AFTER_SECONDS } from '../../../../../../shared/plan-outside/stale.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import type { CardOutsideInput } from '../../../../../../shared/schemas/card-outside.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { HUNDREDTHS_SCALE } from '../../../risk/format.ts'
import type { CardSeed } from '../../types.ts'
import type { LotsSaid } from './blockLots.ts'
import { OUTSIDE_WORDS } from './locale/index.ts'
import styles from './Outside.module.css'
import { ageNow, expiryPassed } from './outsideForm.ts'
import { useNow } from './useNow.ts'

/** The line at the top of a form a block opened, on a clock that goes on while the form stands open (his ruling 3; D-1271). */
export function OutsideNotes({ seed, expiryText }: { readonly seed: CardSeed | undefined; readonly expiryText: string }) {
  const now = useNow()
  return <OutsideLine outside={seed?.outside} now={now} expired={expiryPassed(seed, expiryText, now)} />
}

/**
 * **Where a plan form's figures came from, and how old the read behind them is now** (SCAN-2, D-1267; R4) — at the top of a form a
 * block opened, until it is saved. An old read is a warning in words and in its colour, and so is an expiry that passed while the
 * form stood open; neither shuts anything.
 */
export function OutsideLine({ outside, now, expired = false }: { readonly outside: CardOutsideInput | undefined; readonly now: number; readonly expired?: boolean }) {
  const words = useWords(OUTSIDE_WORDS)
  if (outside === undefined) return null
  const age = ageNow(outside, now)
  const minutes = ageMinutes(age)
  const stale = isStale(age)
  return (
    <div className={styles.outside} role="note" data-outside={outside.source}>
      <p dir="auto">{words.from}</p>
      <p dir="auto" data-outside-age={minutes === null ? 'unknown' : stale ? 'stale' : 'fresh'} className={stale ? styles.stale : undefined}>
        {minutes === null ? words.age.unknown : stale ? words.age.stale(String(minutes), String(STALE_AFTER_SECONDS / 60)) : words.age.fresh(String(minutes))}
      </p>
      {expired && <p dir="auto" className={styles.stale} data-outside-expired>{words.expiryPassed}</p>}
    </div>
  )
}

/** **The three figures under the lots** (R3): the block's, the journal's, and whose is on the form. Nothing for a block with no lots and no second target left out. */
export function BlockLotsLine({ said, priceScale }: { readonly said: LotsSaid | null; readonly priceScale: number | null }) {
  const words = useWords(OUTSIDE_WORDS).lots
  if (said === null || (said.block === null && said.unused === null)) return null
  const lots = (hundredths: number): string => formatScaled(hundredths, HUNDREDTHS_SCALE)
  return (
    <p className={styles.lots} dir="auto" data-block-lots={said.applied}>
      {said.block !== null && words.line(said.block.map(lots).join(' + '), said.journal === null ? '—' : lots(said.journal), words.applied[said.applied])}
      {said.unused !== null && priceScale !== null && <span data-one-target>{said.block === null ? '' : ' · '}{words.oneTarget(formatScaled(said.unused, priceScale))}</span>}
    </p>
  )
}
