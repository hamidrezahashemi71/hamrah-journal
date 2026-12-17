import { ruleVerdicts, thresholdsFor, type RuleVerdicts, type Thresholds } from '../../../../shared/position-checks.ts'
import { formatScaled } from '../../../../shared/price.ts'
import type { InstrumentSpec } from '../../../../shared/risk.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatLots, formatPct, formatRr } from './format.ts'
import { RISK_WORDS } from './locale/index.ts'
import { Note, RiskUnchecked, RiskWithin, RiskWithinMark, RrUnchecked, RrWithin, RrWithinMark } from './RuleNotes.tsx'
import type { RiskDerived, RiskDraft } from './types.ts'

/**
 * **What the account's rules say about the position on screen** — one computation, two tones (D-140).
 *
 * `PROMPT_DAY11E.md` B2: on a `#plan` it is **advice**, before the fact, while he can still change the
 * number. On a `#trade` it is a **mark**: a fact about what he did, said once and quietly, because a red
 * alarm on a finished trade is scolding and the later statistics phase wants something countable.
 *
 * The tone is chosen by **which component the parent renders** — `RrAdvice` or `RrMark` — never by a
 * flag passed into a shared one: the same seam Part 4 §18 cut for the risk fields. The plan form and the
 * scratch calculator list the advice; the trade form lists the marks.
 *
 * **Nothing here can block a save** (B1). These render inside the read-out and are read by nothing that
 * builds a payload. The journal records what he did, including what he should not have done.
 *
 * The words carry the meaning, never the colour (WCAG 1.4.1), and neither tone uses a saturated colour:
 * profit and loss keep those (D-031). The R:R note fires on most of his trades (Part 1 §1, 20 of 25), so
 * it names the number that fixes it rather than raising its voice. Its figures are handed to the words
 * already formatted, and each language places them — and isolates them — where its sentence puts them.
 *
 * **Three answers, not two** (14f, D-220): a rule is broken, kept, or was not checked. The four components here
 * speak only for *broken*; `RuleNotes.tsx` speaks for the other two; and the `…PlanNote` / `…TradeNote` pairs at
 * the foot of this file are what a parent puts in a slot — one per figure, one per tone.
 */

/**
 * The figures the read-out already shows, handed to the rules with the account's thresholds — the ceiling narrowed to the
 * instrument's own per-trade figure where he typed one (RISK-FRAME-1, D-1207, `thresholdsFor`).
 */
export function checksOf(
  source: {
    readonly instrument: (InstrumentSpec & { readonly risk_per_trade_bp: number | null }) | null
    readonly draft: RiskDraft
    readonly derived: RiskDerived | null
    readonly balanceMinor: number | null
  },
  thresholds: Thresholds,
): RuleVerdicts {
  return ruleVerdicts(
    {
      instrument: source.instrument,
      entryScaled: source.draft.entryScaled,
      stopScaled: source.draft.stopScaled,
      riskActualPctBp: source.derived?.riskActualPctBp ?? null,
      rrHundredths: source.derived?.rrHundredths ?? null,
      balanceMinor: source.balanceMinor,
    },
    thresholdsFor(thresholds, source.instrument),
  )
}

/** Advice beside the R:R: the floor, and the target that reaches it. */
export function RrAdvice({ checks, priceScale }: { checks: RuleVerdicts; priceScale: number | null }) {
  const words = useWords(RISK_WORDS).advice
  if (checks.rr.state !== 'broken') return null
  const found = checks.rr.finding
  const target =
    found.targetAtLimitScaled === null || priceScale === null ? null : formatScaled(found.targetAtLimitScaled, priceScale)
  return <Note variant="advice">{words.rrUnder(formatRr(found.limitHundredths), target)}</Note>
}

/** Advice beside the risk: the ceiling, and the size that keeps within it. */
export function RiskAdvice({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).advice
  if (checks.risk.state !== 'broken') return null
  const found = checks.risk.finding
  const lots = found.lotsAtLimitHundredths === null ? null : formatLots(found.lotsAtLimitHundredths)
  return <Note variant="advice">{words.riskOver(formatPct(found.limitBp), lots)}</Note>
}

/** The mark beside a trade's R:R. */
export function RrMark({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).mark
  const { rr } = checks
  return rr.state === 'broken' ? <Note variant="mark">{words.rrUnder(formatRr(rr.finding.limitHundredths))}</Note> : null
}

/** The same fact as `RrMark`, said as information: under the floor, on a setup that has its own exit plan. */
export function RrInformation({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).mark
  const { rr } = checks
  return rr.state === 'broken' ? <span data-rr-information><Note variant="unchecked">{words.rrUnder(formatRr(rr.finding.limitHundredths))}</Note></span> : null
}

/** The mark beside a trade's risk. */
export function RiskMark({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).mark
  const { risk } = checks
  return risk.state === 'broken' ? <Note variant="mark">{words.riskOver(formatPct(risk.finding.limitBp))}</Note> : null
}

/*
 * What a parent puts in a slot. Each renders at most one of its three children, because each child renders
 * only for its own answer — so a figure carries one note, never two.
 */

/** The plan form's and the calculator's note beside the Risk. */
export function RiskPlanNote({ checks }: { checks: RuleVerdicts }) {
  return (
    <>
      <RiskAdvice checks={checks} />
      <RiskWithin checks={checks} />
      <RiskUnchecked checks={checks} />
    </>
  )
}

/** The plan form's and the calculator's note beside the R:R. */
export function RrPlanNote({ checks, priceScale }: { checks: RuleVerdicts; priceScale: number | null }) {
  return (
    <>
      <RrAdvice checks={checks} priceScale={priceScale} />
      <RrWithin checks={checks} />
      <RrUnchecked checks={checks} />
    </>
  )
}

/** The trade form's mark beside the Risk. */
export function RiskTradeNote({ checks }: { checks: RuleVerdicts }) {
  return (
    <>
      <RiskMark checks={checks} />
      <RiskWithinMark checks={checks} />
      <RiskUnchecked checks={checks} />
    </>
  )
}

/**
 * The trade form's mark beside the R:R. **`information`** is for a trade whose setup fixes its own exits (SP2L, D-418;
 * session 6): the same words, in the unchecked note's tone — a fact about the setup, not a rule he broke.
 */
export function RrTradeNote({ checks, tone }: { checks: RuleVerdicts; tone: 'mark' | 'information' }) {
  return (
    <>
      {tone === 'mark' ? <RrMark checks={checks} /> : <RrInformation checks={checks} />}
      <RrWithinMark checks={checks} />
      <RrUnchecked checks={checks} />
    </>
  )
}
