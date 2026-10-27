import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { GateLine } from '../sizing/GateLine.tsx'
import { gateText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'

/**
 * **S1–S6 in the plan form, live** (PLAN-2 item 3, D-765) — the send dialog's rows and its words, at the plan's
 * moment. **A ✖ here is a warning** (D-769): drawn in the warning's tone, and one line says the plan still saves.
 *
 * With no judging of the day (the guard off, or not yet read) S3–S6 can only say «no facts»; they are folded into one
 * line rather than four ✖ he can do nothing about while writing — S1 and S2 still read the plan. No answer at all
 * (the read failed, or has not landed) draws nothing: the form's own notes still speak (`PlanRuleNotes`).
 */
export function PlanGateRows({ answer, currency }: { answer: PlanGateAnswer | null; currency: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  if (answer === null) return null
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const unjudged = answer.rows.slice(2).every((row) => row.reason.key === 'no-facts')
  const shown = unjudged ? answer.rows.slice(0, 2) : answer.rows
  return (
    <div data-plan-gates>
      {shown.map((row) => (
        <GateLine key={row.gate} mark={row.pass ? 'pass' : 'warn'} gate={{ attribute: 'data-plan-gate', value: row.gate }}>
          {gateText(row.reason, words, money, (mood) => moods[mood as keyof typeof moods])}
        </GateLine>
      ))}
      {unjudged && <p className={styles.muted} data-plan-gates-unjudged>{words.planGates.notJudged}</p>}
      {shown.some((row) => !row.pass) && <p className={styles.muted} data-plan-gates-warn-only>{words.planGates.warnOnly}</p>}
    </div>
  )
}
