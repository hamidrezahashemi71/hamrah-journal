/**
 * A `#trade`'s outcome line (UX-2, D-382) — `FARSI_COPY_REVIEW.md` §39, **APPROVED by the owner, 2026-10-10**.
 * `exitEfficiency` is §51's (EXIT-PRICE part 2).
 */
const words = {
  title: 'Outcome',
  /** No card settles the trade: still open, or its close has not been synced. */
  open: 'open, or not synced yet',
  /** Before the close's stamp on the broker's clock; several when it was closed in parts. */
  closed: 'Closed, broker time',
  /** A settling card that carries no broker stamp. */
  noBrokerTime: 'no broker time',
  /** The whole trade: its closes and its own entry commission and swap. */
  net: 'Net',
  /** Before a closed trade's whole net in «فشرده», its one figure (UX-13 Q3 = B, D-1151) — §164, approved 2026-12-05. */
  compactNet: 'Net',
  /** Beside an R that cannot be given, when the trade has no stop when set. */
  rNote: 'no stop when set',
  atClose: 'Stop at close',
  /** Realised move ÷ the most favourable move, beside MFE and MAE (EXIT-PRICE part 2). */
  exitEfficiency: 'exit efficiency',
  /**
   * A sell whose lowest Bid reached its take-profit and which no target fill closed (UX-5, D-500): bars are Bid, a
   * sell's target fills on Ask. The Farsi is the owner's own sentence, from the session's brief (§53).
   */
  targetTouched: 'Target touched on Bid but not filled (spread)',
}

export default words
