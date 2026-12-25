import { useWords } from '../../../../../app/locale/useWords.ts'
import { ExpiryPart, InvalidationPart, StructuralCancelPart } from '../../../../plan-cancel/index.ts'
import type { PlanFormState } from '../usePlanFormState.ts'
import styles from './FastPlan.module.css'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { QuickExpiry } from './QuickExpiry.tsx'
import type { OptionalSlide as Optional } from './slides.ts'

/**
 * **One of the three slides he may pass empty** (FAST-PLAN-1 slides 7–9, D-1229): the plan form's «لغو ساختاری» box, one part of it
 * at a time over the box's own state — its boxes, its words and its refusals, so what is saved is what the form saves.
 */
export function OptionalSlide({ at, accountId, box, errors, onChanged, onExpiry }: {
  readonly at: Optional
  readonly accountId: string
  readonly box: PlanFormState['box']
  /** Why this slide was not left, by column; none until a step was refused. */
  readonly errors: Readonly<Record<string, string>>
  /** An answer changed by a press — a chip is no box, so the slide's own input listener never hears it. */
  readonly onChanged: () => void
  /** A quick time pressed: the box's answer and the step on, in one press. */
  readonly onExpiry: (clock: string) => void
}) {
  const fast = useWords(FAST_PLAN_WORDS)
  const heard = { ...box, set: (next: Parameters<typeof box.set>[0]) => { box.set(next); onChanged() } }
  return (
    <>
      <p className={styles.optional} data-fast-optional>{fast.optional}</p>
      {at === 'cancel' && <StructuralCancelPart box={box} errors={errors} />}
      {at === 'expiry' && (
        <>
          <ExpiryPart box={box} errors={errors} />
          <QuickExpiry accountId={accountId} value={box.texts.expiry} onChoose={onExpiry} />
        </>
      )}
      {at === 'invalidation' && <InvalidationPart box={heard} errors={errors} />}
    </>
  )
}
