import type { ReactNode } from 'react'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import type { ConditionVerdict } from '../../../shared/executor/cancel-conditions.ts'
import { formatScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup, Field, StepperInput, TextInput } from '../../design/index.ts'
import { GateLine } from '../sizing/GateLine.tsx'
import { conditionText, warningText } from './conditionText.ts'
import { draftProblems, type ConditionsDraft, type TimeMode } from './conditions.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'

/**
 * **His cancel conditions, in the send dialog** (UX-10C, D-1016) — a time always, a Bid level optionally, and every
 * row as the server judged it. Untouched, the time is today's rule and its box shows the rule's minutes: «ارسال» is
 * still one press (DS S1, S2). The price is not drawn where it is not offered (the simulator — scope-warden); the
 * dialog decides that, so this block stays a plain view of what it is given.
 */
interface CancelConditionsProps {
  readonly draft: ConditionsDraft
  readonly onChange: (draft: ConditionsDraft) => void
  /** The latest read's verdict; null before the first. */
  readonly verdict: ConditionVerdict | null
  /** The plan symbol's price scale; null when the account defines no such symbol. */
  readonly priceScale: number | null
  readonly priceOffered: boolean
  /** What the plan filled the boxes with (PLAN-CANCEL-1A): a box still holding it says «از پلن» (P2). */
  readonly planned?: ConditionsDraft
  /** Under the price box, the send dialog's «روی چارت» for its level (CHART-1, D-1135) — never the replace's. */
  readonly children?: ReactNode
}

/** The minutes box steps by five, from five: the shortest time the server takes (`MIN_CANCEL_SECONDS`). */
const MINUTE_STEP = { scale: 1, step: 5, min: 5, max: null } as const

export function CancelConditions({ draft, onChange, verdict, priceScale, priceOffered, planned, children }: CancelConditionsProps) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const said = words.conditions
  const problems = draftProblems(draft, priceScale)
  const problem = (field: 'minutes' | 'until' | 'price') => problems.find((one) => one.field === field)
  const priceProblem = problem('price')
  // Today's rule, as the server resolved it — what an untouched box shows.
  const resolved = verdict?.rows.find((row) => row.reason.key === 'time-ok')?.reason
  const ruleMinutes = resolved?.key === 'time-ok' && draft.minutes === null ? resolved.minutes : null
  const ruleClock = resolved?.key === 'time-ok' ? brokerStampIso(resolved.expires_broker_unix).slice(11, 16) : ''
  const price = (scaled: number): string => (priceScale === null ? String(scaled) : formatScaled(scaled, priceScale))
  const modes = [{ value: 'minutes', label: said.modes.minutes }, { value: 'until', label: said.modes.until }] as const
  // P2: a figure the plan filled says so while it is the plan's.
  const untilFromPlan = planned?.until != null && draft.mode === 'until' && draft.until === planned.until ? { note: said.fromPlan } : {}
  const priceFromPlan = planned !== undefined && planned.price !== '' && draft.price === planned.price

  return (
    <section className={styles.conditions} data-executor-conditions aria-label={said.title}>
      <h3 className={styles.conditionsTitle}>{said.title}</h3>
      <div className={styles.conditionsTime}>
        {draft.mode === 'minutes' ? (
          <Field label={said.timeLabel} {...(problem('minutes') === undefined ? {} : { error: said.minutesError })}>
            {({ id, describedBy, invalid }) => (
              <StepperInput
                id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" data-executor-minutes
                value={draft.minutes ?? (ruleMinutes === null ? '' : String(ruleMinutes))}
                step={{ ...MINUTE_STEP, start: ruleMinutes ?? 60 }} labels={{ increase: said.stepUp, decrease: said.stepDown }}
                onStep={(text) => { onChange({ ...draft, minutes: text }) }}
                onChange={(event) => { onChange({ ...draft, minutes: event.target.value }) }}
              />
            )}
          </Field>
        ) : (
          <Field label={said.timeLabel} {...untilFromPlan} {...(problem('until') === undefined ? {} : { error: said.untilError })}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" placeholder={said.untilPlaceholder} data-executor-until
                value={draft.until ?? ruleClock} onChange={(event) => { onChange({ ...draft, until: event.target.value }) }}
              />
            )}
          </Field>
        )}
        <ChipGroup<TimeMode>
          name="executor-cancel-time" label={said.modesLabel} chips={modes} value={draft.mode}
          onChange={(mode) => { onChange({ ...draft, mode: mode ?? draft.mode }) }}
        />
      </div>
      {priceOffered && (
        <Field label={said.priceLabel} note={priceFromPlan ? `${said.fromPlan} · ${said.priceNote}` : said.priceNote} {...(priceProblem?.field === 'price' ? { error: said.priceError(priceProblem.decimals) } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="decimal" data-executor-cancel-price
              value={draft.price} onChange={(event) => { onChange({ ...draft, price: event.target.value }) }}
            />
          )}
        </Field>
      )}
      {priceOffered && children}
      {verdict?.rows.map((row) => (
        <GateLine key={row.condition} mark={row.pass ? 'pass' : 'shut'} gate={{ attribute: 'data-send-condition', value: row.condition }}>
          {conditionText(row.reason, words, price)}
        </GateLine>
      ))}
      {/* What the life runs into (UX-11A2 item 6): ⚠, never ✖ — «ارسال» stays open. */}
      {verdict?.warnings.map((warning) => (
        <GateLine key={warning.key} mark="warn" gate={{ attribute: 'data-send-warning', value: warning.key }}>
          {warningText(warning, words)}
        </GateLine>
      ))}
    </section>
  )
}
