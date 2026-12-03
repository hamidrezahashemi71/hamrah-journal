import { useId } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'

/**
 * **«روی چارت» — a level line of the plan on his chart, asked in the send dialog** (CHART-1, the plan's §2.2 and §5;
 * D-1135; PLAN-CANCEL-1B items 1–4). One native checkbox and its words; unticked unless the plan's line is stored on.
 * `which` names it for the specs: `cancel` beside the price condition while it holds a level, `invalidation` on the row
 * of the plan's invalidation. Nothing is written until the send is accepted — and then inside its own transaction.
 */
export function OnChartBox({ which, checked, disabled, onChange }: {
  readonly which: 'cancel' | 'invalidation'
  readonly checked: boolean
  readonly disabled: boolean
  readonly onChange: (checked: boolean) => void
}) {
  const words = useWords(PLAN_EXECUTOR_WORDS).conditions
  const id = useId()
  return (
    <span className={styles.onChart}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} data-executor-on-chart={which} onChange={(event) => { onChange(event.currentTarget.checked) }} />
      <label htmlFor={id}>{words.onChart}</label>
    </span>
  )
}

/**
 * **The plan's invalidation, read-only, with its «روی چارت»** — «ابطال بعد از پر شدن: 4135.00 — سفارش آن را ندارد»: the order
 * MetaTrader holds does not carry it (the executor never watches it), so the one thing to do with it here is draw it.
 */
export function InvalidationRow({ level, checked, disabled, onChange }: {
  readonly level: string
  readonly checked: boolean
  readonly disabled: boolean
  readonly onChange: (checked: boolean) => void
}) {
  const words = useWords(PLAN_EXECUTOR_WORDS).conditions
  return (
    <p className={styles.invalRow} data-executor-inval-row>
      <span>{words.invalRow(level)}</span>
      <OnChartBox which="invalidation" checked={checked} disabled={disabled} onChange={onChange} />
    </p>
  )
}
