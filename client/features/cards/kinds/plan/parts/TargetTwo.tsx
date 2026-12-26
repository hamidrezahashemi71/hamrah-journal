import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, Field, Tooltip } from '../../../../../design/index.ts'
import { formatLots } from '../../../risk/format.ts'
import { PriceField, RiskRow, VolumeField } from '../../../risk/RiskFields.tsx'
import { PLAN_PARTS_WORDS } from './locale/index.ts'
import type { TargetTwo } from './useTargetTwo.ts'
import styles from './Parts.module.css'

/**
 * **«+ هدف دوم»** (PLAN-PARTS-2, D-1236) — on the first target's own label line, taking no height, and only once that target
 * is there. Before the three prices in the tree, so Tab still runs entry → stop → target → size (S3).
 */
export function AddTargetTwo({ two }: { readonly two: TargetTwo }) {
  const words = useWords(PLAN_PARTS_WORDS).form
  if (!two.offered) return null
  return (
    <span className={styles.add}>
      <Button size="sm" variant="ghost" autoFocus={two.pressed === 'remove'} data-target-two-add onClick={two.add}>{words.add}</Button>
    </span>
  )
}

/**
 * **The second target, the first half's lots, and what they leave for the second** — a row under the prices, there only on a
 * two-target plan. The second half is a figure, never a box: one number is his, the other is the total less it.
 */
export function TargetTwoRow({ two, errors }: { readonly two: TargetTwo; readonly errors: Record<string, string> }) {
  const words = useWords(PLAN_PARTS_WORDS).form
  if (!two.open) return null
  return (
    <div className={styles.row} data-target-two>
      <RiskRow>
        <PriceField
          label={words.target2} priceScale={two.scale} value={two.texts.target2} onChange={two.setTarget2} autoFocus={two.pressed === 'add'}
          {...(errors.target2_price_scaled !== undefined ? { error: errors.target2_price_scaled } : {})}
        />
        <VolumeField
          label={words.part1} value={two.texts.part1} onChange={two.setPart1}
          {...(errors.part1_lots_hundredths !== undefined ? { error: errors.part1_lots_hundredths } : {})}
        />
        <Field label={words.part2}>
          {({ id }) => <output id={id} className={styles.half} dir="ltr" data-second-half>{two.texts.part2 === null ? '—' : formatLots(two.texts.part2)}</output>}
        </Field>
      </RiskRow>
      <span className={styles.remove}>
        <Tooltip text={words.remove}><Button size="sm" variant="ghost" aria-label={words.remove} data-target-two-remove onClick={two.remove}>×</Button></Tooltip>
      </span>
    </div>
  )
}
