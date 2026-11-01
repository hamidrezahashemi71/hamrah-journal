/**
 * BRK-1's breakout line and the automatic #analysis link (D-867…D-872) — `FARSI_COPY_REVIEW.md` §104, approved 2026-11-01. One calm
 * line on a #plan's and a #trade's card, never a control (the brief); figures Latin (UX rule 5); a part the journal could
 * not derive is left out, and a snapshot with none reads «unknown».
 */
const en = {
  lead: 'Breakout:',
  unknown: 'Breakout: unknown',
  compression: (ratio: string): string => `compression ${ratio}`,
  touches: (count: number): string => (count === 1 ? '1 touch' : `${String(count)} touches`),
  approach: { SPIKE: 'spike', CHANNEL: 'channel', NONE: 'no approach' },
  room: (r: string): string => `room ${r}R`,
  session: { ASIA: 'Asia', LONDON_OPEN: 'London open', LONDON: 'London', NY_OPEN: 'New York open', NY: 'New York', OTHER: 'off-session' },
  news: {
    ahead: (minutes: number): string => `news in ${String(minutes)} min`,
    since: (minutes: number): string => `${String(minutes)} min after news`,
    now: 'news now',
  },
  /** The plan the journal linked to an #analysis by itself, with its one-press undo (the brief's item 3). */
  link: {
    line: (time: string): string => `Linked automatically to the #analysis of ${time}`,
    undo: 'Unlink',
    done: 'The #analysis link was removed',
    failed: 'The link was not removed — try again',
  },
}

export default en
