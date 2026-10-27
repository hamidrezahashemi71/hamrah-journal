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
  /** SIM-3 (§86): no terminal — the window's switch is the way back in. */
  replayDown: 'The replay is not answering — switch to Work and back to the Simulator.',
  /** SIM-2b (SIM-F6): the points every simulated fill and exit is moved against him — §85, PROPOSED. */
  slippage: (points: string): string => `Slippage ${points} pt`,
  /** «معاملهٔ دستی» (SIM-2b, D-748) — §85, PROPOSED. */
  manual: {
    open: 'Manual trade',
    lots: 'Lots',
    sl: 'Stop',
    tp: 'Target',
    buy: 'Buy',
    sell: 'Sell',
    close: 'Close',
    opened: (side: string, lots: string, price: string): string => `${side} ${lots} at ${price}`,
    refused: (why: string): string => `Refused: ${why}`,
    bad: (what: string): string => `${what} is not a number at this symbol’s digits`,
    replayDown: 'the replay is not answering',
  },
  /** SIM-3d (§86): the one day tab of a random day, and the month header's place, while its date is hidden. */
  playedDay: 'Played day',
  /** SIM-3 (§86): the session's progress, 01:00 → 23:59, read aloud by its time. */
  progress: 'Day 01:00 → 23:59',
  /** SIM-3 item 5 (§86, APPROVED — Q7: «روز», one word for one thing): the one-screen result of the played day. */
  result: {
    open: 'Day result',
    title: 'Day result',
    tag: 'Simulator',
    loading: 'Reading the day…',
    failed: (why: string): string => `The result could not be read: ${why}`,
    nextDay: 'Next day',
    close: 'Close',
  },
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
