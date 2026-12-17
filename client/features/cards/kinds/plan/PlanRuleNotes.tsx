import type { PlanGateAnswer } from '../../../../../shared/executor/plan-gates.ts'
import type { RuleVerdicts } from '../../../../../shared/position-checks.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { PLAN_EXECUTOR_WORDS } from '../../../plan-executor/locale/index.ts'
import { formatLots } from '../../risk/format.ts'
import { RiskPlanNote, RrPlanNote } from '../../risk/PositionNotes.tsx'
import { Note } from '../../risk/RuleNotes.tsx'
import { rrVerdictOfRow } from './rrVerdictOfRow.ts'

/**
 * **The plan form's notes beside the Risk and the R:R, once the gate rows can speak** (owner's ruling 2026-10-27,
 * D-770): the rows decide. The R:R note keeps its three appearances, its verdict read off S2; the risk note keeps the
 * number that fixes a ✖ S3, from the row's own cap — so a note and its row can never disagree. Where the rows cannot
 * judge, the account's own notes (D-140) still stand alone: no answer yet, or a risk the guard has no facts for. One
 * verdict on screen per figure, never two.
 */
const RISK_UNJUDGED = new Set(['no-facts', 'unpriced', 'exit-cost-unknown'])

export function PlanRiskNote({ answer, checks }: { answer: PlanGateAnswer | null; checks: RuleVerdicts }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).planGates
  const s3 = answer?.rows[2]
  if (answer === null || s3 === undefined || RISK_UNJUDGED.has(s3.reason.key)) return <RiskPlanNote checks={checks} />
  const lots = answer.lots_at_cap_hundredths
  if ((s3.reason.key !== 'risk-above' && s3.reason.key !== 'risk-above-symbol') || lots === null) return null
  return <Note variant="advice">{words.lotsAtCap(formatLots(lots))}</Note>
}

export function PlanRrNote({ answer, checks, priceScale, entryScaled, stopScaled, targetScaled }: {
  answer: PlanGateAnswer | null
  checks: RuleVerdicts
  priceScale: number | null
  entryScaled: number | null
  stopScaled: number | null
  targetScaled: number | null
}) {
  const s2 = answer?.rows[1]
  // The row's verdict, in the note's own three appearances (D-220): kept, broken with its fix, not checked.
  const rr = s2 === undefined ? checks.rr : rrVerdictOfRow(s2, { entryScaled, stopScaled, targetScaled })
  return <RrPlanNote checks={{ ...checks, rr }} priceScale={priceScale} />
}
