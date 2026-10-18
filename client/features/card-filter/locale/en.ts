/** The day's filter (FIELD-1D) — `FARSI_COPY_REVIEW.md` §71, PROPOSED. */
const en = {
  button: 'Filter',
  /** While a filter is on: how many of the day's cards it shows. */
  count: (shown: number, total: number): string => `${String(shown)} of ${String(total)}`,
  hint: 'Show only some of this day’s cards. The review, the export and the sync still see every card.',
  kinds: 'Card type',
  tags: 'Tag',
  untagged: 'No tag',
  starred: 'Starred',
  clear: 'Clear filter',
  /** A card he saved in this view that the filter would hide: kept on screen, faint, until the day or the filter changes. */
  kept: 'Does not match the filter — shown because you just changed it.',
}

export default en
