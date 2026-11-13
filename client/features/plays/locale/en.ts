/** PLAY-1A (D-992, D-993) — FARSI_COPY_REVIEW §124, PROPOSED. «پلی» and «بدون پلی» are his (the brief). */
const en = {
  label: 'Play',
  none: 'No play',
  /** The `#plan` form's one refusal of a blank play (his Q4). */
  required: 'Choose a play — or “No play”.',
  side: { LONG: 'Long', SHORT: 'Short' },
  /** «پایان روز»'s list, under «روز تمام شد». */
  untagged: {
    title: (n: number): string => `Today’s trades with no play: ${String(n)} — one press each`,
    saved: 'Play saved',
    failed: (why: string): string => `Not saved: ${why}`,
  },
}

export default en
