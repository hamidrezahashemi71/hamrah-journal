import type { ReactNode } from 'react'

import styles from './AlertStrip.module.css'

/**
 * **The strip's two rows above the alerts, always drawn** (FIELD-3 item 2, D-638 — amended by GUARD-BOX-1, D-1141, from
 * four rows to two): the guard's one faint line (`GuardLine`, which owns its reserved row and its disclosure — today; on any
 * other day the row is the strip's, holding a past day's results in one faint line, DAY-STATS-1 C3, D-1159), and
 * «پایان روز»'s line. Each is one line high on every day — today with its words, a past day or a read still on its way
 * blank — so the cards below start at the same height whatever the day holds (BUG-2's reserved rows, D-569). What the
 * budget's, the notices' and the guard's own rows said is the guard's now (the side box, or the faint line's press).
 */
export function StripRows({ guard, dayEnd, untagged }: {
  /** The faint line's reserved row — and, under it, the guard's now when his press opened it. */
  guard: ReactNode
  /**
   * «پایان روز» (GREEN-3 D): today only — the button, or how the day was ended — with «مکث»'s state and press before it
   * (PAUSE-1, D-1122), at every width (PAUSE-1 point 8: they stay here, never in the side box). On a reserved line of its
   * own, at its inline end — never in a one-line text row (a row is cut with an ellipsis, and a control cut in half cannot
   * be pressed); the line is one high on every day (D-569), the presses' boxes overhanging it into the row gaps.
   */
  dayEnd: ReactNode
  /** PLAY-1A (D-993): today's untagged trades, once the day is ended — a row of its own under «پایان روز»'s line. */
  untagged?: ReactNode
}) {
  return (
    <>
      {guard}
      <div className={styles.endRow} data-strip-row="day-end">
        {dayEnd !== null && dayEnd !== undefined && dayEnd !== false && <div className={styles.dayEnd}>{dayEnd}</div>}
      </div>
      {untagged}
    </>
  )
}
