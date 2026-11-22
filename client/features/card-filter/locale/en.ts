/** The day's filter (FIELD-1D) — `FARSI_COPY_REVIEW.md` §71, PROPOSED. */
const en = {
  button: 'Filter',
  /** While a filter is on: how many of the day's cards it shows. */
  count: (shown: number, total: number): string => `${String(shown)} of ${String(total)}`,
  hint: 'Show only some of this day’s cards. The review, the export and the sync still see every card.',
  kinds: 'Card type',
  /** One choice of the kinds' group: the plans still open (UX-11 item 9) — §143, APPROVED 2026-11-22. */
  openPlans: 'Open plans',
  /** A choice's name, read aloud: pressing it keeps that choice alone and closes the panel (UX-11 item 10) — §143, APPROVED 2026-11-22. */
  only: (name: string): string => `Only ${name}`,
  tags: 'Tag',
  untagged: 'No tag',
  starred: 'Starred',
  clear: 'Clear filter',
  /** A card he saved in this view that the filter would hide: kept on screen, faint, until the day or the filter changes. */
  kept: 'Does not match the filter — shown because you just changed it.',
}

export default en
