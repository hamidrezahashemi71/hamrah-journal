/**
 * Settings → the account → «اعلان‌ها» (DESK-NOTIFY-1, D-1097) — `FARSI_COPY_REVIEW.md` §150 rows 1, 5–7, APPROVED 2026-11-24 (row 19, the save error, APPROVED 2026-11-25). English
 * is the source (O4). The speaker has no visible words: `fill.label` is the row's text and its accessible name; `on` / `off`
 * are its tooltip's second line, the state and what a press does.
 */
const en = {
  title: 'Notices',
  fill: {
    label: 'Sound when a plan fills',
    on: 'On — a short sound and a note in the screen’s corner when a plan’s order fills.',
    off: 'Off — a fill is only written on its card.',
  },
  /** ORDER-END-1 part 2 (D-1138) — `FARSI_COPY_REVIEW.md` §159 rows 1–3, APPROVED 2026-12-04 as proposed. */
  orderEnd: {
    label: 'Notice when a plan’s order ends unfilled',
    on: 'On — a soft sound, and a note in the screen’s corner and on the day’s page, when a plan’s order ends without filling. It closes by itself.',
    off: 'Off — an order’s end is only written on its plan.',
  },
  loadError: 'These settings could not be read.',
  saveError: 'The setting was not saved — it is as it was.',
}

export default en
