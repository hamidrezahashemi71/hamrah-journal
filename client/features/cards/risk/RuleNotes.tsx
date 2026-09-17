import type { ReactNode } from 'react'

import type { RiskMissing, RrMissing, RuleVerdicts } from '../../../../shared/position-checks.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatPct, formatRr } from './format.ts'
import { RISK_WORDS } from './locale/index.ts'
import styles from './Risk.module.css'

/**
 * **A rule kept, and a rule not checked** — the two answers besides "broken" (14f, D-220).
 *
 * *Within* has a tone of its own, `--compliance-within`: quiet, and never the jade that means profit. A
 * well-sized plan that went on to lose and a trade that made money must not wear the same colour; one is
 * process, the other outcome (D-031, extended). The words carry the figure against its limit, so the colour
 * is only the fast read (WCAG 1.4.1). As with the warnings, the plan's sentence and the trade's tag are two
 * components, and the parent's choice between them is the tone (D-140).
 *
 * *Not checked* has no tone at all — plain secondary text saying what is missing — so it cannot be taken
 * for a pass. It is said only when there is something a person could supply: a threshold, or a target. No
 * position, no size and no balance say nothing here; the figure's em dash, and the form's own balance
 * sentence, already do.
 */

type NoteVariant = 'advice' | 'mark' | 'within' | 'withinMark' | 'unchecked'

export function Note({ variant, children }: { variant: NoteVariant; children: ReactNode }) {
  return <span className={`${styles.note} ${styles[variant]}`}>{children}</span>
}

/** Inside the ceiling, on a plan: the risk against it. */
export function RiskWithin({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).within
  const { risk } = checks
  if (risk.state !== 'within') return null
  return <Note variant="within">{words.risk(formatPct(risk.actual), formatPct(risk.limit))}</Note>
}

/** On or above the floor, on a plan: the R:R against it. */
export function RrWithin({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).within
  const { rr } = checks
  if (rr.state !== 'within') return null
  const say = rr.actual === rr.limit ? words.rrAt : words.rrAbove
  return <Note variant="within">{say(formatRr(rr.actual), formatRr(rr.limit))}</Note>
}

/** The mark beside a trade's risk, when it kept the ceiling. */
export function RiskWithinMark({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).withinMark
  const { risk } = checks
  return risk.state === 'within' ? <Note variant="withinMark">{words.risk(formatPct(risk.limit))}</Note> : null
}

/** The mark beside a trade's R:R, when it kept the floor. */
export function RrWithinMark({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).withinMark
  const { rr } = checks
  return rr.state === 'within' ? <Note variant="withinMark">{words.rr(formatRr(rr.limit))}</Note> : null
}

/** Which missing things the read-out speaks for, and in which words. Absent here is silence. */
const RISK_UNCHECKED: Partial<Record<RiskMissing, 'noCeiling'>> = { 'no-ceiling': 'noCeiling' }
const RR_UNCHECKED: Partial<Record<RrMissing, 'noFloor' | 'noTarget'>> = { 'no-floor': 'noFloor', 'no-target': 'noTarget' }

export function RiskUnchecked({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).unchecked
  const { risk } = checks
  const key = risk.state === 'unchecked' ? RISK_UNCHECKED[risk.missing] : undefined
  return key === undefined ? null : <Note variant="unchecked">{words[key]}</Note>
}

export function RrUnchecked({ checks }: { checks: RuleVerdicts }) {
  const words = useWords(RISK_WORDS).unchecked
  const { rr } = checks
  const key = rr.state === 'unchecked' ? RR_UNCHECKED[rr.missing] : undefined
  return key === undefined ? null : <Note variant="unchecked">{words[key]}</Note>
}
