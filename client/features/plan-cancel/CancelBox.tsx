import { useEffect, useState } from 'react'

import type { InvalidationKind } from '../../../shared/schemas/plan-rules.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup, Field, TextInput } from '../../design/index.ts'
import { PriceField } from '../cards/risk/RiskFields.tsx'
import { boxColumns, boxSummary, invalidationOf, levelText } from './box.ts'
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
  const { texts, set, opening, structure, scale } = box
  const invalidation = invalidationOf(texts, opening, scale)
  const summary = boxSummary(texts, opening, scale)
  const side = direction ?? 'LONG'
  const holds = [
    summary.level === null ? null : words.summary.level(summary.level),
    summary.expiry === null ? null : words.summary.expiry(summary.expiry),
    summary.invalidation === null || direction === null ? null : words.summary.invalidation[summary.invalidation.rule][side](summary.invalidation.level),
  ].filter((part): part is string => part !== null)
  const kinds = (['M5_CLOSE_BEYOND', 'TRADES_BEYOND'] as const).map((kind) => ({ value: kind, label: words.box.kinds[kind] }))
  // P2: the structure «ساخت #plan» found says so; a level away from it is his own.
  const typed = boxColumns(texts, opening, scale).invalidation_level_scaled
  const source = structure === null || typed === null ? null : typed === structure ? words.box.fromStructure : words.box.manual
  const error = (column: (typeof COLUMNS)[number]): { error?: string } => (errors[column] === undefined ? {} : { error: errors[column] })

  return (
    <details className={styles.box} open={open} onToggle={(event) => { setOpen(event.currentTarget.open) }} data-plan-cancel-box>
      <summary className={styles.summary}>
        <span>{words.box.title}</span>
        {holds.length > 0 && <span className={styles.holds} dir="auto" data-plan-cancel-holds>{holds.join(' · ')}</span>}
      </summary>
      <div className={styles.part}>
        <PriceField label={words.box.level} value={levelText(texts, opening, scale)} priceScale={scale} onChange={(level) => { set({ level }) }} {...error('structural_cancel_price_scaled')} />
        <Field label={words.box.why} {...error('structural_cancel_reason')}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} aria-invalid={invalid} value={texts.reason} data-plan-cancel-why onChange={(event) => { set({ reason: event.target.value }) }} />
          )}
        </Field>
        <Field label={words.box.expiry} hint={words.box.expiryHint} {...error('plan_expiry_broker_minute')}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" placeholder={words.box.expiryPlaceholder}
              value={texts.expiry} data-plan-cancel-expiry onChange={(event) => { set({ expiry: event.target.value }) }}
            />
          )}
        </Field>
      </div>
      <div className={styles.part}>
        <p className={styles.partTitle}>{words.box.invalidation}</p>
        <ChipGroup<InvalidationKind> name="plan-invalidation-kind" label={words.box.kindLabel} chips={kinds} value={invalidation.rule} onChange={(invKind) => { set({ invKind, invLevel: invalidation.level }) }} />
        {errors.invalidation_kind !== undefined && <p className={styles.source} role="alert">{errors.invalidation_kind}</p>}
        <PriceField
          label={words.box.invalidationLevel} value={invalidation.level} priceScale={scale}
          // A level typed with no kind takes «بسته‌شدن M5» — his own example's kind (13:57); a chip changes it.
          onChange={(invLevel) => { set({ invLevel, invKind: invalidation.rule ?? (invLevel.trim() === '' ? null : 'M5_CLOSE_BEYOND') }) }}
          {...error('invalidation_level_scaled')}
        />
        {source !== null && <p className={styles.source} data-plan-cancel-source>{source}</p>}
      </div>
    </details>
  )
}
