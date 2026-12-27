import { useEffect, useState } from 'react'

import type { InvalidationKind } from '../../../shared/schemas/plan-rules.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup, Field, TextInput } from '../../design/index.ts'
import { PriceField } from '../cards/risk/RiskFields.tsx'
import { boxColumns, boxSummary, invalidationOf, levelText, type BoxColumns } from './box.ts'
import { PLAN_CANCEL_WORDS } from './locale/index.ts'
import styles from './PlanCancel.module.css'
import type { CancelBox as Box } from './useCancelBox.ts'

/** The box's columns, for the errors that open it. */
const COLUMNS = ['structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute', 'invalidation_kind', 'invalidation_level_scaled'] as const

/**
 * **«لغو ساختاری (اختیاری)» on the plan form** (PLAN-CANCEL-1A; his rulings of 2026-11-20 13:32, 13:43, 13:57; D-1043) — one
 * closed box, a native `<details>` as the card's history is, after the size and before «پلی», so Tab still runs entry →
 * stop → target → size (S3). Closed, its summary names what it holds; it opens by itself when a part of it refuses the
 * save. Open: the structural cancel and «چرا»; «ساعت انقضا» on the broker's clock, the send dialog's own field; «ابطال بعد
 * از پر شدن» — the plan's one invalidation, its kind in his words and its level, the derivation's until he types his own.
 * The three parts stand below, each alone, for «پلن سریع» to ask one a slide.
 */
export function CancelBox({ box, errors, direction }: {
  readonly box: Box
  readonly errors: Readonly<Record<string, string>>
  readonly direction: Direction | null
}) {
  const words = useWords(PLAN_CANCEL_WORDS)
  const [open, setOpen] = useState(false)
  const refused = COLUMNS.some((column) => errors[column] !== undefined)
  useEffect(() => { if (refused) setOpen(true) }, [refused])
  const { texts, opening, scale } = box
  const summary = boxSummary(texts, opening, scale)
  const side = direction ?? 'LONG'
  const holds = [
    summary.level === null ? null : words.summary.level(summary.level),
    summary.expiry === null ? null : words.summary.expiry(summary.expiry),
    summary.invalidation === null || direction === null ? null : words.summary.invalidation[summary.invalidation.rule][side](summary.invalidation.level),
  ].filter((part): part is string => part !== null)

  return (
    <details className={styles.box} open={open} onToggle={(event) => { setOpen(event.currentTarget.open) }} data-plan-cancel-box>
      <summary className={styles.summary}>
        <span>{words.box.title}</span>
        {holds.length > 0 && <span className={styles.holds} dir="auto" data-plan-cancel-holds>{holds.join(' · ')}</span>}
      </summary>
      <div className={styles.part}>
        <StructuralCancelPart box={box} errors={errors} />
        <ExpiryPart box={box} errors={errors} />
      </div>
      <div className={styles.part}>
        <InvalidationPart box={box} errors={errors} />
      </div>
    </details>
  )
}

/** **What the box holds, said without the box** (SCAN-2, D-1271) — on a plan's one row: the structural cancel, its reason and the invalidation; the expiry has its own place there. */
export function CancelBoxLine({ box: { texts, opening, scale }, direction }: { readonly box: Box; readonly direction: Direction | null }) {
  const words = useWords(PLAN_CANCEL_WORDS)
  const { level, invalidation } = boxSummary(texts, opening, scale)
  if (level === null && invalidation === null) return null
  const { structural_cancel_reason: reason } = boxColumns(texts, opening, scale)
  return (
    <div data-plan-cancel-held>
      <p className={styles.line} dir="auto">
        {[level === null ? null : words.card.line(level), invalidation === null ? null : words.summary.invalidation[invalidation.rule][direction ?? 'LONG'](invalidation.level)].filter((part) => part !== null).join(' · ')}
      </p>
      {reason !== null && <p className={styles.reason} dir="auto">{reason}</p>}
    </div>
  )
}

/**
 * **The «لغو ساختاری» box's three parts, each alone** (FAST-PLAN-1 slides 7–9, D-1229) — the plan form's box draws them together,
 * «پلن سریع» one a slide, over the one state `useCancelBox` holds: the same boxes, the same columns, the same refusals.
 */
interface PartProps {
  readonly box: Box
  /** The refusals to show, by column. */
  readonly errors: Readonly<Record<string, string>>
}

const errorOf = (errors: PartProps['errors'], column: keyof BoxColumns): { error?: string } => (errors[column] === undefined ? {} : { error: errors[column] })

/** The structural cancel and «چرا». */
export function StructuralCancelPart({ box: { texts, set, opening, scale }, errors }: PartProps) {
  const words = useWords(PLAN_CANCEL_WORDS).box
  return (
    <>
      <PriceField label={words.level} value={levelText(texts, opening, scale)} priceScale={scale} onChange={(level) => { set({ level }) }} {...errorOf(errors, 'structural_cancel_price_scaled')} />
      <Field label={words.why} {...errorOf(errors, 'structural_cancel_reason')}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} aria-invalid={invalid} value={texts.reason} data-plan-cancel-why onChange={(event) => { set({ reason: event.target.value }) }} />
        )}
      </Field>
    </>
  )
}

/** «ساعت انقضا», on the broker's clock — the send dialog's own field. */
export function ExpiryPart({ box: { texts, set }, errors }: PartProps) {
  const words = useWords(PLAN_CANCEL_WORDS).box
  return (
    <Field label={words.expiry} hint={words.expiryHint} {...errorOf(errors, 'plan_expiry_broker_minute')}>
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" placeholder={words.expiryPlaceholder}
          value={texts.expiry} data-plan-cancel-expiry onChange={(event) => { set({ expiry: event.target.value }) }}
        />
      )}
    </Field>
  )
}

/** «ابطال بعد از پر شدن» — its kind in his words and its level, the derivation's until he types his own. */
export function InvalidationPart({ box: { texts, set, opening, structure, scale }, errors }: PartProps) {
  const words = useWords(PLAN_CANCEL_WORDS).box
  const invalidation = invalidationOf(texts, opening, scale)
  const kinds = (['M5_CLOSE_BEYOND', 'TRADES_BEYOND'] as const).map((kind) => ({ value: kind, label: words.kinds[kind] }))
  // P2: the structure «ساخت #plan» found says so; a level away from it is his own.
  const typed = boxColumns(texts, opening, scale).invalidation_level_scaled
  const source = structure === null || typed === null ? null : typed === structure ? words.fromStructure : words.manual
  return (
    <>
      <p className={styles.partTitle}>{words.invalidation}</p>
      <ChipGroup<InvalidationKind> name="plan-invalidation-kind" label={words.kindLabel} chips={kinds} value={invalidation.rule} onChange={(invKind) => { set({ invKind, invLevel: invalidation.level }) }} />
      {errors.invalidation_kind !== undefined && <p className={styles.source} role="alert">{errors.invalidation_kind}</p>}
      <PriceField
        label={words.invalidationLevel} value={invalidation.level} priceScale={scale}
        // A level typed with no kind takes «بسته‌شدن M5» — his own example's kind (13:57); a chip changes it.
        onChange={(invLevel) => { set({ invLevel, invKind: invalidation.rule ?? (invLevel.trim() === '' ? null : 'M5_CLOSE_BEYOND') }) }}
        {...errorOf(errors, 'invalidation_level_scaled')}
      />
      {source !== null && <p className={styles.source} data-plan-cancel-source>{source}</p>}
    </>
  )
}
