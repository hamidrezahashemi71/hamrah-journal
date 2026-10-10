/**
 * A `#trade`'s outcome line (UX-2, D-382) — `FARSI_COPY_REVIEW.md` §39, **PROPOSED**, awaiting the owner's ruling.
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
  /** Beside an R that cannot be given, when the trade has no stop when set. */
  rNote: 'no stop when set',
  atClose: 'Stop at close',
}

export default words
