/** A card's edit history (FIELD-1E) — `FARSI_COPY_REVIEW.md` §72, PROPOSED. Actor and field names: `shared/card-revisions/labels.ts`. */
const en = {
  /** The accordion's line, collapsed: how many saves changed the card after it was written. */
  title: (count: number): string => `Edit history (${String(count)})`,
  loading: 'Reading the history…',
  loadError: 'The history could not be read.',
}

export default en
