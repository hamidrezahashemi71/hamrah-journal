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
