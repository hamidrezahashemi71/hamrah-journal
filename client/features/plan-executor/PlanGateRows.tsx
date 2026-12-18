import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { GateRow } from '../../../shared/executor/send-gates.ts'
import type { EntryFar } from '../../../shared/plan-build/entry-far.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { PLAN_BUILD_WORDS } from '../plan-build/locale/index.ts'
import { entryFarText } from '../plan-build/sourceText.ts'
import { GateLine } from '../sizing/GateLine.tsx'
import { SURVIVE_WORDS } from '../survive/locale/index.ts'
import { DoubtAnswer } from './DoubtAnswer.tsx'
import { fixFieldOf } from './fixField.ts'
import { gateText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'

const SETUP_LOCK = 'SETUP_LOCK'
const ENTRY_FAR = 'ENTRY_FAR'

/** Which rows are drawn: every row, as the form does, or only the named ones — the fast plan's slide 6 (FAST-PLAN-1, D-1211). */
export type GateRowsShown = 'all' | { readonly only: readonly string[] }

/** The guard judged nothing of the day: S3–S6 can only say «no facts», which warns of nothing he can fix. */
const isUnjudged = (answer: PlanGateAnswer): boolean => answer.rows.slice(2).every((row) => row.reason.key === 'no-facts')

/**
 * **The rows that warn** — the one definition of "something is wrong" for the form's rows and for the fast plan's slide 6
 * (FAST-PLAN-1, D-1211): a ✖ the form draws, the setup lock, «ورود دور از سطح پلن». No answer warns of nothing, and a day the
 * guard did not judge warns of S1 and S2 alone: the send dialog judges all ten again at the press.
 */
export function warningIdsOf(answer: PlanGateAnswer | null, entryFar: EntryFar | null = null): readonly string[] {
  const rows = answer === null ? [] : isUnjudged(answer) ? answer.rows.slice(0, 2) : answer.rows
  return [
    ...rows.filter((row) => !row.pass).map((row) => row.gate),
    ...(answer?.setup_outside === true ? [SETUP_LOCK] : []),
    ...(entryFar !== null ? [ENTRY_FAR] : []),
  ]
}

/**
 * **S1–S6 in the plan form, live** (PLAN-2 item 3, D-765) — the send dialog's rows and its words, at the plan's
 * moment. **A ✖ here is a warning** (D-769): drawn in the warning's tone, and one line says the plan still saves.
 *
 * With no judging of the day (the guard off, or not yet read) S3–S6 can only say «no facts»; they are folded into one
 * line rather than four ✖ he can do nothing about while writing — S1 and S2 still read the plan. No answer at all
 * (the read failed, or has not landed) draws nothing: the form's own notes still speak (`PlanRuleNotes`).
 *
 * **«فقط پوزیشن‌ها …» once under them** (RISK-FRAME-1 session 2, D-1209; FARSI §178 row 17): the plan's symbol has a day cap or the
 * firm's open-risk limit is set — S4 and S5 here count positions only, the send counts MetaTrader's orders waiting too.
 *
 * **The setup lock last** (SURVIVE-1 §3, D-781): «ستاپ خارج از فهرست این حساب», a row beside S1–S6 and never one of
 * them — the send dialog does not read it, so it cannot make a plan unsendable (C7).
 *
 * **«ورود دور از سطح پلن» beside it** (PLAN-3 item 4, P3, D-838): an entry farther than K × ATR from the level a built
 * plan stands on. A warning, never a gate — the executor's rows are untouched; the dialog shows it while «اصلاح» has
 * this form open.
 *
 * **`show={{ only }}` is the fast plan's slide 6** (FAST-PLAN-1, D-1211): the rows named, each with the mark it has now — so a
 * row that was ✖ turns to ✓ in its own place — and no line about the rows that are not there.
 */
export function PlanGateRows({ answer, currency, entryFar = null, show = 'all' }: { answer: PlanGateAnswer | null; currency: string; entryFar?: EntryFar | null; show?: GateRowsShown }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const survive = useWords(SURVIVE_WORDS)
  const build = useWords(PLAN_BUILD_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  if (answer === null && entryFar === null) return null
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const rows = answer?.rows ?? []
  const named = (id: string): boolean => show === 'all' || show.only.includes(id)
  const unjudged = show === 'all' && answer !== null && isUnjudged(answer)
  const shown = unjudged ? rows.slice(0, 2) : rows.filter((row) => named(row.gate))
  const outside = answer?.setup_outside === true && named(SETUP_LOCK)
  const far = named(ENTRY_FAR) ? entryFar : null
  const counts = show === 'all' || named('S4') || named('S5') // «فقط پوزیشن‌ها» is about these two rows
  return (
    <div data-plan-gates>
      {shown.map((row) => (
        <GateLine key={row.gate} mark={row.pass ? 'pass' : 'warn'} gate={{ attribute: 'data-plan-gate', value: row.gate }}>
          {gateText(row.reason, words, money, (mood) => moods[mood as keyof typeof moods])}
        </GateLine>
      ))}
      {outside && <GateLine mark="warn" gate={{ attribute: 'data-plan-gate', value: SETUP_LOCK }}>{survive.mark('warn')}{survive.setupOutside}</GateLine>}
      {far !== null && <GateLine mark="warn" gate={{ attribute: 'data-plan-gate', value: ENTRY_FAR }}>{survive.mark('warn')}{entryFarText(far, build)}</GateLine>}
      {unjudged && <p className={styles.muted} data-plan-gates-unjudged>{words.planGates.notJudged}</p>}
      {!unjudged && counts && answer?.positions_only === true && <p className={styles.muted} data-plan-gates-positions-only>{words.planGates.positionsOnly}</p>}
      {(outside || far !== null || shown.some((row) => !row.pass)) && <p className={styles.muted} data-plan-gates-warn-only>{words.planGates.warnOnly}</p>}
    </div>
  )
}

/**
 * **The send dialog's ten rows, S1–S10, ✓ or ✖** (EXEC-1, spec §4.1; S10 RISK-FRAME-1, D-1209) — and what a row offers beside or under it: «اصلاح» on a ✖
 * a box of the plan can change (PLAN-2, D-767), and under S7's ✖ of a send MetaTrader answered unclearly his two presses
 * (EXEC-SENT-1, D-1106). Composed in the row, never in `GateLine`: the sizing panel's and the plan form's rows are the same
 * line and know nothing of it. Out of `SendButton.tsx`, which keeps the reading and the sending.
 */
export function SendGateRows({ rows, currency, onFix, onSaid }: {
  readonly rows: readonly GateRow[]
  readonly currency: string
  readonly onFix: (field: NonNullable<ReturnType<typeof fixFieldOf>>) => void
  readonly onSaid: () => void
}) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  return rows.map((row) => {
    const field = fixFieldOf(row)
    return (
      <div key={row.gate} className={styles.gateRow}>
        <GateLine mark={row.pass ? 'pass' : 'shut'} gate={{ attribute: 'data-send-gate', value: row.gate }}>
          {gateText(row.reason, words, money, (mood) => moods[mood as keyof typeof moods])}
        </GateLine>
        {field !== null && <Button size="sm" variant="ghost" data-executor-fix={row.gate} onClick={() => { onFix(field) }}>{words.fix}</Button>}
        {row.reason.key === 'plan-unknown' && <DoubtAnswer key={row.reason.order} order={row.reason.order} look={row.reason.look} place="row" onSaid={onSaid} />}
      </div>
    )
  })
}
