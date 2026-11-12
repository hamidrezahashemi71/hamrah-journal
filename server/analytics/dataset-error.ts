/**
 * **The analytics datasets disagree with themselves** (UX-8 B3, D-981) — a day with no row, a card derived but not in
 * its view (or the reverse), a value that is not what its column holds. Each was a plain `Error`, which the app's
 * handler turned into a bare «internal error» with nothing logged; named, the stats route says DATA_INCOHERENT and logs
 * the sentence. A defect when it happens, never his data's fault: the message says where.
 */
export class DatasetIncoherent extends Error {
  override name = 'DatasetIncoherent'
}
