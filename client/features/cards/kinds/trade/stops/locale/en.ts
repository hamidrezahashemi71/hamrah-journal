/**
 * A `#trade`'s stop lines (day 23C-2, Addendum A) — `FARSI_COPY_REVIEW.md` §37, **PROPOSED**, awaiting the owner's ruling.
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
  atCloseNote: 'may differ from the stop when set',
  stop: 'SL',
  target: 'TP',
  units: { h: 'h', min: 'min', s: 's' },
}

export default words
