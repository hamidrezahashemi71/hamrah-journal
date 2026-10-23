/**
 * The simulator's own words (SIM-1) — `FARSI_COPY_REVIEW.md` §83, **PROPOSED**: the window's title and the transport
 * bar in the SIM journal's header. «همراه — شبیه‌ساز» is the brief's. Figures stay Latin (CLAUDE.md UX rule 5).
 */
const en = {
  name: 'Simulator',
  windowTitle: 'hamrah — simulator',
  bar: 'Simulator clock',
  clock: 'Broker time',
  play: 'Play',
  pause: 'Pause',
  speed: 'Speed',
  step: 'One bar',
  nextDay: 'Next day',
  hideDates: 'Hide dates',
  /** `Bid` and `Ask` are MetaTrader's own names, Latin in both languages (§56's ruling, as the calculator's line). */
  quote: (bid: string, ask: string): string => `Bid ${bid} · Ask ${ask}`,
  replayDown: 'The replay is not answering — start the simulator with pnpm sim.',
  weekdays: {
    sunday: 'Sunday',
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
  },
}

export default en
