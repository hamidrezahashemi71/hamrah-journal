/**
 * «سیگنال‌های امروز (سایه)» — SIG-A's shadow list beside the day (D-856) — `FARSI_COPY_REVIEW.md` §102, approved with the
 * plan (2026-10-31). Calm on purpose: a record of what the detector found, never an alert. Figures are Latin.
 */
const en = {
  title: 'Today’s signals (shadow)',
  close: 'Fold today’s signals',
  rail: 'Signals',
  empty: 'No signal yet today — the detector watches 10:30–15:10 broker time',
  /** SIG-HIST-1 (D-1075): the box on a day that is not today — `FARSI_COPY_REVIEW.md` §144, PROPOSED (his Q3: Set A). */
  titlePast: 'This day’s signals (shadow)',
  closePast: 'Fold this day’s signals',
  emptyPast: 'No shadow signal on this day',
  /**
   * The head's speaker (DESK-NOTIFY-1 part A, D-1136) — `FARSI_COPY_REVIEW.md` §150 rows 2–4, APPROVED 2026-11-24; its save
   * error is row 19, APPROVED 2026-11-25 (the voices' own words). `label` is its name and its tooltip's first line.
   */
  notice: {
    label: 'Desktop notice for new signals',
    on: 'On — each new signal of today shows in the screen’s corner. Press to turn it off.',
    off: 'Off — new signals stay in this box. Press to be told on the desktop.',
    saveError: 'The setting was not saved — it is as it was.',
  },
  /** The line on top: the count, each outcome that occurs, and how many he took — zero counts left out. */
  summary: {
    signals: (n: string): string => `${n} signal${n === '1' ? '' : 's'}`,
    TARGET: (n: string): string => `${n} target`,
    STOP: (n: string): string => `${n} stop`,
    BE: (n: string): string => `${n} breakeven`,
    TIME: (n: string): string => `${n} day end`,
    UNFILLED: (n: string): string => `${n} unfilled`,
    OPEN: (n: string): string => `${n} open`,
    NOT_JUDGED: (n: string): string => `${n} not judged`,
    taken: (n: string): string => `taken ${n}`,
    line: (parts: readonly string[]): string => parts.join(' · '),
  },
  /** What the market did, by the declared rule (D-951): the walk's word — TIME is the rule's flat at 23:50 broker. */
  outcome: { TARGET: 'Target', STOP: 'Stop', BE: 'Breakeven', TIME: 'Day end', UNFILLED: 'Unfilled' },
  /** Why there is no outcome: the day not over (his Q1 — judged after the close), not judged yet, the bar missing, too far a stop. */
  verdict: { OPEN: 'Open', NOT_JUDGED: 'Not judged', NO_BAR: 'No bar', NO_SIZE: 'Below min lot' },
  /** What he did (D-1074), from the records — «not known» until his MetaTrader is known recorded past the signal. */
  action: { TAKEN: 'Taken', SENT_UNFILLED: 'Sent, unfilled', PLAN_MADE: 'Plan made', LET_PASS: 'Let pass', UNKNOWN: 'Not known' },
  /** The rule's own day when it would not have taken the signal — apart from what he did (his Q2). */
  dayRule: { BUSY: 'Busy', CAPPED: 'Capped', DAY_STOP: 'Day stop' },
  dayRuleTitle: { BUSY: 'The rule’s own trade was still open', CAPPED: 'The rule had taken two already', DAY_STOP: 'The rule had stopped for the day at −2 %' },
  /** His trade, still open or closed only in part: no figure yet. */
  realOpen: 'open',
  /** The detail's money: the rule's walk at its own size, 1 % of a fixed 10 000 (R5: one size, so R is this ÷ 100). */
  hypothetical: 'At 1 % of 10 000:',
  /**
   * «آمار»'s section (SIG-HIST-1, D-1076): its heading, the range's line, and its one CSV — the stats CSV's own words
   * (§117), so the two presses read alike.
   */
  stats: {
    title: 'Shadow signals',
    csv: 'Save CSV',
    csvDone: 'Saved in',
    csvNone: 'No folder chosen — nothing was written.',
    csvRefused: (why: string): string => `Not saved: ${why}`,
    failed: (why: string): string => `The shadow signals were not read: ${why}`,
  },
  /** «آمار»'s table (D-1078): by structure, taken beside not taken, at the rule's own size — §144, PROPOSED. */
  table: {
    caption: 'By structure — what the rule’s walk made of each signal, at its own size (1 % of 10 000)',
    side: 'Side',
    structure: 'Structure',
    hour: 'Hour',
    allHours: 'All hours',
    hourOf: (hour: string): string => `${hour}:00`,
    action: 'What you did',
    region: 'Shadow signals by structure',
    head: {
      structure: 'Structure', signals: 'Signals', TARGET: 'Target', STOP: 'Stop', BE: 'Breakeven', TIME: 'Day end', UNFILLED: 'Unfilled',
      notTaken: 'Not taken', taken: 'Taken', ruleWouldNot: 'Rule would not', notJudged: 'Not judged',
    },
    total: 'All',
    /** A side's n, then its expectancy per filled walk — or nothing to average. */
    sideN: (n: string): string => `n ${n}`,
    interval: (low: string, high: string): string => `${low} … ${high}`,
    small: 'small sample',
    unknownN: (n: string): string => `not known whether taken: ${n}`,
    empty: 'No shadow signal with these filters.',
  },
  /** The row's press, read aloud: it opens the signal's levels under it. */
  details: (time: string): string => `The ${time} signal’s levels`,
  oldConnector: 'Restart the MetaTrader connector once for signals',
  side: { LONG: 'Buy', SHORT: 'Sell' },
  context: { WITH: 'with the trend', RANGE: 'range', NONE: 'structure not set' },
  news: 'news ±15',
  /** The calendar could not be read for that half hour: not known — never shown as "no news". */
  newsUnknown: 'news unknown',
  /** The three levels, left to right in both languages — SIG-B's alert line names them the same way. */
  levels: (e1: string, sl: string, tp: string): string => `E1 ${e1} · SL ${sl} · TP ${tp}`,
  /** A row's tooltip: the signal bar's minute on the broker's clock — the minute on his MetaTrader chart. */
  brokerTime: (time: string): string => `Signal bar ${time} broker time`,
  /** UX-11 item 29 (D-1052): one press per row opens the ordinary plan form filled from the signal; he saves it. */
  plan: {
    make: 'Make a plan',
    made: 'Plan made',
    reading: 'Reading…',
    failed: 'The plan did not open — the account’s settings were not read.',
    /** The plan's text: the signal it was made from, on his clock and the broker's, and the structure in force at its minute. */
    from: (time: string, brokerTime: string, structure: string): string => `From the shadow signal of ${time} (signal bar ${brokerTime} broker time) — structure: ${structure}`,
    structure: { UP: 'up', DOWN: 'down', RANGE: 'range', NONE: 'not set' },
    /** SIG-HIST-1 item 5 (D-1077): the plan's second line when the bars say a level was reached since the signal — §144. */
    reached: (time: string, levels: readonly string[]): string => `By ${time} the price had already reached ${levels.join(' · ')}`,
    /** The bars since the signal could not be read: said once, never in the plan — the plan opened as always. */
    notRead: 'The price since the signal was not read — the plan opened without that line.',
  },
}

export default en
