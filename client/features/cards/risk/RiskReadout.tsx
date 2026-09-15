import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import type { RiskRefusal } from '../../../../shared/risk.ts'
import { formatLots, formatPct, formatRr } from './format.ts'
import type { RiskDerived } from './types.ts'
import styles from './Risk.module.css'

/**
 * The four figures the whole feature exists to put on screen, recomputed as he types.
 *
 * `PHASE2_PLAN_CARD_SPEC.md` Part 1 §1 is the argument for why this is the feature rather than a
 * warning: his risk per trade spanned **71×**, from $1.93 to $137.42, and a warning cannot fix
 * inconsistent risk. Showing what a position actually costs, while he is choosing it, can.
 *
 * ## Three things it must never do
 *
 * **It shows the realised risk, never the intended budget** (§5 rule 2). After the volume is
 * floored to the lot step the two differ, and the intended one is the number that would mislead —
 * he would read $100.00 on a position that risks $98.91.
 *
 * **It judges nothing itself.** Whether a figure breaks the account's rules is `positionChecks`'
 * question (D-140), and what is said about it arrives through `riskNote` / `rrNote` from the parent —
 * advisory, and never able to stop a save.
 *
 * **It is not a disabled field.** Nothing here is typed, so it is painted as a surface rather than
 * as a greyed-out input — a read-only value and an unavailable control are different states, and
 * dimming these would say the figures had been switched off.
 */
interface RiskReadoutProps {
  /** What `derive()` computed, or null when there is no instrument to compute against. */
  derived: RiskDerived | null
  /**
   * The volume, in hundredths of a lot.
   *
   * Passed separately rather than added to `RiskDerived`, because it is **not derived** — it is the
   * draft's own value, which the human may have typed himself. Folding it in would put a field of
   * the card inside the shape whose whole meaning is "computed, never stored".
   */
  lots: number | null
  currency: string
  /**
   * What the account's rules say beside the Risk and the R:R — slots rather than a flag, so the parent
   * decides the tone by what it puts here (`PositionNotes.tsx`, D-140). Absent is silence.
   */
  riskNote?: ReactNode
  rrNote?: ReactNode
}

export function RiskReadout({ derived, lots, currency, riskNote, rrNote }: RiskReadoutProps) {
  const money = derived?.riskActualMinor ?? null
  const pct = derived?.riskActualPctBp ?? null
  const rr = derived?.rrHundredths ?? null
  const refusal = derived?.refusal ?? null

  return (
    <div className={styles.readout} aria-live="polite">
      {/*
        The money and the percentage are **one figure**, not two. They are the same fact said twice
        — "$100.00, which is 1.00% of the account" — and splitting them cost a second label ("of
        balance") that read as a heading for a number standing on its own.
      */}
      <Figure
        label="Risk"
        value={
          money === null
            ? null
            : `${formatMinor(money)} ${currency}${pct === null ? '' : ` · ${formatPct(pct)}`}`
        }
        note={riskNote}
      />
      <Figure label="R:R" value={rr === null ? null : formatRr(rr)} note={rrNote} />
      <Figure label="Size" value={lots === null ? null : `${formatLots(lots)} lot`} />
      {refusal !== null && (
        <p className={styles.refusal} role="status">
          {REFUSAL_TEXT[refusal]}
        </p>
      )}
    </div>
  )
}

function Figure({ label, value, note }: { label: string; value: string | null; note?: ReactNode }) {
  return (
    <span className={styles.figure}>
      <span className={styles.figureLabel}>{label}</span>
      {/* `dir="ltr"` isolates the composed figure — `100.00 USD · 1.00%` read `USD · 1.00% 100.00` in a
          right-to-left page (D-155). It stays a `<span>`: `readForm` reads a figure as two spans. */}
      <span className={`${styles.figureValue} ${value === null ? styles.figureEmpty : ''}`} dir="ltr">
        {/* An em dash rather than a blank: the slot is empty on purpose, not broken. */}
        {value ?? '—'}
      </span>
      {/* Beside the number it is about — his eyes are on the figure, not on a banner (B5). */}
      {note}
    </span>
  )
}

/**
 * **A refusal is an answer** (§5 rule 3). A stop so wide that even the minimum lot busts the budget
 * has a real thing to say — *this trade cannot be taken at this risk* — and that is more useful
 * than a number arrived at by relaxing the constraint the feature exists to hold.
 *
 * The sentence carries the meaning on its own; the colour is not doing the work (WCAG 1.4.1).
 */
const REFUSAL_TEXT: Record<RiskRefusal, string> = {
  NO_STOP_DISTANCE: 'The stop is at the entry, so there is no risk to size against.',
  BELOW_MIN_LOT:
    'Even the smallest lot risks more than that, so this trade cannot be taken at this risk.',
}
