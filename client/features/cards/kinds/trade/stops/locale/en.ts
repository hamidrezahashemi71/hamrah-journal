/**
 * A `#trade`'s stop lines (day 23C-2, Addendum A) — `FARSI_COPY_REVIEW.md` §37, **APPROVED by the owner, 2026-10-10**.
 */
const words = {
  /** The stop risk and R:R are computed from, and who saw it set. */
  whenSet: 'Stop when set',
  source: {
    ORDER: 'with the opening order',
    RECORDER: 'from the recorder',
    TERMINAL_LOG: "from this terminal's log",
  },
  withoutStop: (duration: string) => `${duration} without a stop`,
  /** The open position's stop when the recorder started — never "when set", because it did not see it set. */
  startup: 'Seen at startup',
  /** The closing deal's stop — shown, never used for risk. */
  atClose: 'Stop at close',
  /** The closing deal's target — the close line's second value, named whole (§72 Q3). */
  targetAtClose: 'Target at close',
  atCloseNote: 'may differ from the stop when set',
  stop: 'SL',
  target: 'TP',
  units: { h: 'h', min: 'min', s: 's' },
  /**
   * The stop and target history (STOP-HIST-1) — `FARSI_COPY_REVIEW.md` §67, **APPROVED by the owner, 2026-10-18**
   * (D-621). Oldest first in the full list, the arrow pointing to the later value in the reading direction; the compact
   * line shows the latest alone.
   */
  history: { SL: 'SL moves', TP: 'TP moves' },
  removed: 'removed',
  notRecorded: 'not recorded',
  widened: 'widened',
  locked: 'locked',
  /** A stop moved toward the entry, still on the losing side — his «کمتر شد» (§67 Q2, D-621). */
  reduced: 'reduced',
  arrow: '→',
  all: (count: number) => `all ${String(count)}`,
  less: 'less',
}

export default words
