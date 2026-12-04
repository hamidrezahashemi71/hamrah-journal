import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * **The prop firm's two limits, in words** (PROP-1, `FARSI_COPY_REVIEW.md` §77 — the owner ruled the wording as proposed,
 * 2026-10-20). A part of the live guard's locale (`en.ts` holds it as `prop`), in a file of its own so neither grows
 * past the line rule. Every figure arrives formatted and Latin: a percentage as its digits alone, the sign before it.
 */
const prop = {
  /** R27, by the state it moved to (D-647). */
  R27: {
    warn: (pct: string, limit: string, tickets: string): ReactNode => `Open risk reached 80% of its limit: ${pct}% of ${limit}% — positions ${tickets}.`,
    breach: (pct: string, limit: string, tickets: string): ReactNode => `Open risk is over its limit: ${pct}% of ${limit}% — positions ${tickets}.`,
    ok: (pct: string, limit: string): ReactNode => `Open risk is back under 75% of its limit: ${pct}% of ${limit}%.`,
    unknown: (tickets: string): ReactNode => `Open risk is unknown — a position has no stop: ${tickets}.`,
    unknownOther: (reason: ReactNode): ReactNode => sentence('Open risk is unknown: ', reason),
  },
  /** R28, by the state it moved to. A loss is said with its minus. */
  R28: {
    warn: (pct: string, limit: string, tickets: string): ReactNode => `Floating loss reached 80% of its limit: −${pct}% of ${limit}% — positions ${tickets}.`,
    breach: (pct: string, limit: string, tickets: string): ReactNode => `Floating loss is over its limit: −${pct}% of ${limit}% — positions ${tickets}.`,
    ok: (pct: string, limit: string): ReactNode => `Floating loss is back under 75% of its limit: −${pct}% of ${limit}%.`,
  },
  /** R15 on a day with no budget, only the prop limits — the limits follow as its note. */
  dayStart: 'Today: the prop limits.',
  /** After R15's sentence: the limits in force, and what they are a percentage of. */
  dayLimits: (parts: ReactNode, basis: string): ReactNode => sentence(parts, ` (${basis}).`),
  openRiskLimit: (limit: string): ReactNode => `Open risk limit ${limit}%`,
  floatingLimit: (limit: string): ReactNode => `floating loss limit ${limit}%`,
  basis: { balance_sod: 'of the day’s start balance', equity_now: 'of equity' },
  /** The strip's line (D-650). */
  strip: {
    openRisk: (pct: string, limit: string): ReactNode => `Open risk ${pct}% of ${limit}%`,
    openRiskUnknown: 'Open risk unknown',
    floating: (signedPct: string, limit: string): ReactNode => `floating ${signedPct}% of ${limit}%`,
    floatingHint: 'Floating = equity − balance: open swap is in it, the commission of closing is not.',
  },
  /** Settings → account: the group beside the guard's thresholds. */
  settings: {
    title: 'Prop rules',
    intro: 'The prop firm’s own limits. An empty box switches that rule off.',
    openRisk: 'Max open risk (%)',
    openRiskHint: 'The risk open to your stops, with the commission of closing — warned at 80% of it and over it.',
    floating: 'Max floating loss (%)',
    floatingHint: 'Equity below balance — warned at 80% of it and over it. A floating profit never counts.',
    error: 'Enter a percentage from 0.01 to 100.00, like 2.00 — or leave it empty to switch the rule off.',
    basis: 'Percentages of',
    basisOptions: { balance_sod: 'the balance at the start of the broker’s day', equity_now: 'the equity now' },
  },
}

export default prop
