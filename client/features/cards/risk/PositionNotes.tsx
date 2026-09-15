import type { ReactNode } from 'react'

import { positionChecks, type PositionChecks, type Thresholds } from '../../../../shared/position-checks.ts'
import { formatScaled } from '../../../../shared/price.ts'
import type { InstrumentSpec } from '../../../../shared/risk.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatLots, formatPct, formatRr } from './format.ts'
import { RISK_WORDS } from './locale/index.ts'
import type { RiskDerived, RiskDraft } from './types.ts'
import styles from './Risk.module.css'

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
 */

/** The figures the read-out already shows, handed to the rules with the account's thresholds. */
export function checksOf(
  source: {
    readonly instrument: InstrumentSpec | null
    readonly draft: RiskDraft
    readonly derived: RiskDerived | null
    readonly balanceMinor: number | null
  },
  thresholds: Thresholds,
): PositionChecks {
  return positionChecks(
    {
      instrument: source.instrument,
      entryScaled: source.draft.entryScaled,
      stopScaled: source.draft.stopScaled,
      riskActualPctBp: source.derived?.riskActualPctBp ?? null,
      rrHundredths: source.derived?.rrHundredths ?? null,
      balanceMinor: source.balanceMinor,
    },
    thresholds,
  )
}

/** Advice beside the R:R: the floor, and the target that reaches it. */
export function RrAdvice({ checks, priceScale }: { checks: PositionChecks; priceScale: number | null }) {
  const words = useWords(RISK_WORDS).advice
  const found = checks.rrBelowMin
  if (found === null) return null
  const target =
    found.targetAtLimitScaled === null || priceScale === null ? null : formatScaled(found.targetAtLimitScaled, priceScale)
  return <Note variant="advice">{words.rrUnder(formatRr(found.limitHundredths), target)}</Note>
}

/** Advice beside the risk: the ceiling, and the size that keeps within it. */
export function RiskAdvice({ checks }: { checks: PositionChecks }) {
  const words = useWords(RISK_WORDS).advice
  const found = checks.riskOverMax
  if (found === null) return null
  const lots = found.lotsAtLimitHundredths === null ? null : formatLots(found.lotsAtLimitHundredths)
  return <Note variant="advice">{words.riskOver(formatPct(found.limitBp), lots)}</Note>
}

/** The mark beside a trade's R:R. */
export function RrMark({ checks }: { checks: PositionChecks }) {
  const words = useWords(RISK_WORDS).mark
  const found = checks.rrBelowMin
  return found === null ? null : <Note variant="mark">{words.rrUnder(formatRr(found.limitHundredths))}</Note>
}

/** The mark beside a trade's risk. */
export function RiskMark({ checks }: { checks: PositionChecks }) {
  const words = useWords(RISK_WORDS).mark
  const found = checks.riskOverMax
  return found === null ? null : <Note variant="mark">{words.riskOver(formatPct(found.limitBp))}</Note>
}

function Note({ variant, children }: { variant: 'advice' | 'mark'; children: ReactNode }) {
  return <span className={`${styles.note} ${styles[variant]}`}>{children}</span>
}
