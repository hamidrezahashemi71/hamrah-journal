import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { breakEvenBp } from '../../../../shared/break-even.ts'
import type { RiskRefusal } from '../../../../shared/risk.ts'
import { ltr } from '../../../app/locale/isolate.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatLots, formatPct, formatRr } from './format.ts'
import { RISK_WORDS } from './locale/index.ts'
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
  /**
   * Beside the R:R: the win rate it needs (`BreakEvenFigure`). A slot, filled by the plan form and the calculator
   * and left empty by the trade form — on a finished trade it is retrospective noise (14, D-203).
   */
  breakEven?: ReactNode
}

/** Which of the read-out's words says each refusal — a lookup, so the refusal's name never becomes a sentence. */
const REFUSAL_WORD: Record<RiskRefusal, 'noStop' | 'belowMinLot'> = {
  NO_STOP_DISTANCE: 'noStop',
  BELOW_MIN_LOT: 'belowMinLot',
}

export function RiskReadout({ derived, lots, currency, riskNote, rrNote, breakEven }: RiskReadoutProps) {
  const words = useWords(RISK_WORDS).readout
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

        Each value isolates what is Latin and leaves the rest to the page (D-163, amending D-155): the
        risk figure and the R:R are all figures, so all of each is isolated; the size is a number and a
        unit, and only the number is — `0.08 لات` reads right to left with `0.08` whole.
      */}
      <Figure
        label={words.risk}
        value={
          money === null
            ? null
            : ltr(`${formatMinor(money)} ${currency}${pct === null ? '' : ` · ${formatPct(pct)}`}`)
        }
        note={riskNote}
      />
      <Figure label={words.rr} value={rr === null ? null : ltr(formatRr(rr))} note={rrNote} />
      {breakEven}
      <Figure label={words.size} value={lots === null ? null : words.lots(formatLots(lots))} />
      {refusal !== null && (
        <p className={styles.refusal} role="status">
          {words[REFUSAL_WORD[refusal]]}
        </p>
      )}
    </div>
  )
}

/**
 * **The win rate the R:R on screen needs to break even** — `p = 1 / (1 + R)`, audit §1.5.
 *
 * "Before costs" is said here, once, as the figure's hint — not on every saved plan, where a caveat repeated on
 * every card stops being read. With no R:R the slot shows the em dash, like its neighbours.
 */
export function BreakEvenFigure({ derived }: { derived: RiskDerived | null }) {
  const words = useWords(RISK_WORDS).readout
  const bp = breakEvenBp(derived?.rrHundredths ?? null)
  return <Figure label={words.breakEven} value={bp === null ? null : ltr(formatPct(bp))} hint={words.beforeCosts} />
}

function Figure({ label, value, note, hint }: { label: string; value: ReactNode; note?: ReactNode; hint?: string }) {
  return (
    <span className={styles.figure}>
      <span className={styles.figureLabel}>{label}</span>
      {/* It stays a `<span>`: `readForm` reads a figure as two spans, label then value (D-151). */}
      <span className={`${styles.figureValue} ${value === null ? styles.figureEmpty : ''}`}>
        {/* An em dash rather than a blank: the slot is empty on purpose, not broken. */}
        {value ?? '—'}
      </span>
      {hint !== undefined && <span className={styles.figureHint}>{hint}</span>}
      {/* Beside the number it is about — his eyes are on the figure, not on a banner (B5). */}
      {note}
    </span>
  )
}
