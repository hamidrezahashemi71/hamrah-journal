import type { PrepCardView } from '../../../shared/prep/view.ts'
import { formatScaled } from '../../../shared/price.ts'
import { TRADABLE_PREP_KINDS } from '../../../shared/schemas/prep.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { ShutTip } from '../day-pause/index.ts'
import { PLAN_BUILD_WORDS } from '../plan-build/locale/index.ts'
import { usePlanPress } from '../plan-build/usePlanPress.ts'
import { PREP_WORDS } from './locale/index.ts'
import { planBodyOf } from './panel.ts'
import styles from './PrepPanel.module.css'

/**
 * **The prep's four tradable levels, each with its «ساخت #plan»** (PREP-1, R1, R2; D-941) — kind, price, touches and one
 * button with its side said on it, prefilling PLAN-3's form from the run alone. Moved out of `PrepPanel` whole (SMB7-C)
 * so «آیین پیش‌بازار»'s scenarios step builds its plans from the same buttons, never a copy of them. Without `onPlan` (a
 * page that cannot open a plan form) the levels are shown with no button.
 */
export function PrepLevels({ cardId, accountId, view, instruments, onPlan }: {
  cardId: string
  accountId: string
  view: PrepCardView
  instruments: readonly Instrument[]
  onPlan: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(PREP_WORDS)
  const build = useWords(PLAN_BUILD_WORDS)
  const { reading, shut, press } = usePlanPress(accountId, instruments, onPlan ?? (() => undefined))
  return (
    <ul className={styles.levels}>
      {view.levels.map((level) => {
        const key = `prep-${level.kind}`
        return (
          <li key={level.kind} className={styles.level} data-prep-level={level.kind}>
            <span>{level.kind}</span>
            <span className="tabular" dir="ltr">{formatScaled(level.price_scaled, view.price_scale)}</span>
            <span className={styles.quiet} dir="ltr">×{level.touches_48h}</span>
            {onPlan === undefined ? null : (
              <ShutTip shut={shut}>
                <Button size="sm" variant="ghost" disabled={reading !== null} aria-disabled={shut === null ? undefined : true} aria-busy={reading === key} data-plan-build={key}
                  onClick={() => void press(key, { account_id: accountId, prep_card_id: cardId, item: TRADABLE_PREP_KINDS.indexOf(level.kind) }, level.side, (facts) => planBodyOf(facts, words))}>
                  {reading === key ? build.reading : build.zone[level.side]}
                </Button>
              </ShutTip>
            )}
          </li>
        )
      })}
    </ul>
  )
}
