import type { ReactNode } from 'react'

/**
 * «آمار» — the statistics page (STATS-1A, D-893) — `FARSI_COPY_REVIEW.md` §108, **APPROVED by the owner, 2026-11-02**.
 * Labels and figures only: no sentence on this page advises (the brief's standing rule). Figures arrive formatted,
 * Latin (UX rule 5); money comes first and R after it, always beside it (R5).
 */
const en = {
  title: 'Statistics',
  from: 'From',
  to: 'To',
  loadError: (why: string): string => `The statistics could not be read: ${why}`,
  /** A failed read by the name the server gave it (UX-8 B3, D-981, `shared/stats-failure.ts`) — the cause is in its log. */
  failure: {
    JOURNAL_BUSY: 'the journal was busy — open it again',
    JOURNAL_UNREADABLE: 'the journal file could not be opened — the server log says why',
    DATA_INCOHERENT: 'the statistics data does not agree with itself — the server log says where',
    UNKNOWN: 'server error — the details are in the server log',
  },
  /** The accounts list, which shared «The statistics could not be read» with the report until B3. */
  accountsError: (why: string): string => `The accounts could not be read: ${why}`,
  /** An address naming none of his open accounts (D-1162) — `FARSI_COPY_REVIEW.md` §166 row 1, APPROVED 2026-12-06 09:50. */
  unknownAccount: 'No open account of yours has this address.',
  /** Nothing in the range: says what to do next (UX rule 8). */
  empty: 'No trade in this range — widen the range, or record a trade first.',
  mode: { SIM: 'Simulator', MECHANICAL: 'Mechanical player' },
  /** A cell under five trades: its n, and this — no figure (UI_DESIGN_SYSTEM §6). */
  small: 'small sample',
  noR: 'no R',
  execution: {
    title: 'Plan execution',
    fromPlan: (from: number, n: number): string => `From a plan: ${String(from)} of ${String(n)}`,
    adherence: (yes: number, partly: number, no: number, none: number): string =>
      `Followed the plan? yes ${String(yes)} · partly ${String(partly)} · no ${String(no)} · not answered ${String(none)}`,
    exits: (byPlan: number, closes: number, other: number, unread: number): string =>
      `Closes by my rule: ${String(byPlan)} of ${String(closes)} · other ${String(other)} · reason not known ${String(unread)}`,
    gates: (gated: number, n: number, rows: number): string => `Entered despite a panel warning: ${String(gated)} of ${String(n)} (${String(rows)} rows)`,
    mistakes: (perTrade: string, total: number, n: number): string => `Mistakes per trade: ${perTrade} (${String(total)} tags, n ${String(n)})`,
    outside: (outside: number, read: number): string => `Play outside the account’s list: ${String(outside)} of ${String(read)}`,
  },
  works: 'What works',
  costs: 'What cost',
  mistakes: 'Mistakes',
  smallTitle: 'Small samples',
  none: 'None in this range.',
  columns: { cell: 'Cell', sum: 'Total', perTrade: 'Per trade' },
  dimension: {
    setup: 'Play', entry_type: 'Entry', entry_mood: 'Mood at entry', session: 'Session', plan_age: 'Plan age',
    since_loss: 'Since the last loss', trade_no: 'Trade of the day', exit_reason: 'Exit', after_peak: 'Day after a new peak',
    order_type: 'Order type', // GREEN-4, §122
  },
  key: {
    notSaid: 'not recorded', NO_PLAN: 'no plan', LT10: 'under 10 min', '10_60': '10–60 min', GT60: 'over 60 min',
    LT15: 'under 15 min', GE15: '15 min or more', NONE: 'no loss before it', MIXED: 'mixed', YES: 'yes', NO: 'no',
    tradeNo: (n: string): string => `trade ${n}`, tradeLater: 'trade 3 or later', AFTER_CLOSE: 'Play named after the close', // §171 row 24
  },
  equity: {
    title: 'Equity curve',
    /** The chart's title is the question it answers (UI_DESIGN_SYSTEM §6). */
    question: 'Where does the account stand, and how near did it come to the firm’s limits?',
    legend: {
      balance: 'Balance', equity: 'Lowest equity of the day', bound: '≤ worst case',
      /** The hollow point's hint (§108 Q2): what the bound is, and that the day's real equity went no lower. */
      boundHint: 'Estimated from the trades’ worst moves — the day’s real equity went no lower than this',
      peak: 'Peak', r31: 'Total limit (R31)', r30: 'Daily limit (R30)',
    },
    profitFactor: (value: string, n: number): ReactNode => `Profit factor ${value} (n ${String(n)})`,
    noLoss: (n: number): string => `Profit factor: no loss (n ${String(n)})`,
    /** Toma's early band, the brief's caption — the only caption of part 1. */
    caption: '1.3–2.0 starting range',
    drawdown: 'Max drawdown',
    ofPeak: (pct: string, n: number): ReactNode => `${pct} of the peak · ${String(n)} trades`,
    streak: 'Longest losing streak',
    trades: (n: number): string => `${String(n)} trades`,
    worstDay: 'Worst day',
    noneYet: 'none',
  },
  missed: {
    title: 'Missed plays',
    line: (n: number, target: number, stop: number, neither: number, ambiguous: number, unread: number): string =>
      `${String(n)} missed — to the target ${String(target)} · to the stop ${String(stop)} · neither ${String(neither)} · unclear ${String(ambiguous)} · not read ${String(unread)}`,
    // PLAY-1A (D-994) — FARSI_COPY_REVIEW §124, PROPOSED.
    plays: {
      caption: 'By play — hypothetical: had I taken them. Never added to the real trades.',
      columns: { play: 'Play', target: 'To the target', stop: 'To the stop', winRate: 'Hypothetical win rate', meanR: 'Hypothetical mean R' },
      noDecided: 'none has reached its target or its stop yet',
      unknownR: (n: number): string => `R unknown: ${String(n)}`,
    },
  },
  // STATS-1B (D-905 … D-907) — FARSI_COPY_REVIEW §109, PROPOSED. Labels and figures only; the 2×2's two captions are his.
  process: {
    title: 'Process × outcome',
    right: 'Process right',
    broken: 'Process broken',
    won: 'Won',
    lost: 'Lost',
    /** His two captions (amendment C) — the only words on the block besides its labels. */
    captionLost: 'Loss with the right process = data',
    captionWon: 'Profit with a broken process = danger',
    trades: (n: number): string => `Trades (${String(n)})`,
  },
  skills: {
    title: 'Three skills, by month',
    name: { IDEA: 'Idea', EXECUTION: 'Execution', PERFORMANCE: 'Performance' },
    /** The month's lowest scored tile — his word, nothing more (amendment D). */
    lowest: 'lowest',
  },
  breakouts: {
    title: 'Breakout anticipation',
    stamped: (n: number, noTrigger: number, noTriggerWord: string): string => `Plans stamped: ${String(n)} · ${noTriggerWord}: ${String(noTrigger)}`,
    columns: { bucket: 'Bucket', triggered: 'Triggered', followed: 'Followed', taken: 'Taken trades' },
    dimension: { compression: 'Compression', touches: 'Touches', approach: 'Approach', session: 'Session', room: 'Room', news: 'News' },
    /** Each edge arrives from `BREAKOUT_BUCKETS`, formatted — never a number written here. */
    key: {
      TIGHT: (edge: string): string => `under ${edge}`,
      MID: (low: string, high: string): string => `${low}–${high}`,
      LOOSE: (edge: string): string => `over ${edge}`,
      touches: (n: string): string => `${n} touches`,
      SHORT: (edge: string): string => `under ${edge}`,
      ROOM: (edge: string): string => `${edge} or more`,
      NEAR: (minutes: string): string => `under ${minutes} min`,
      FAR: (minutes: string): string => `${minutes} min or more`,
      unknown: 'not known',
    },
  },
  capture: {
    title: 'Move capture',
    trades: (n: number): string => `Trades with an excursion reading: ${String(n)}`,
    median: (pct: string, n: number): ReactNode => `Median capture: ${pct} (n ${String(n)})`,
    available: 'Best moves',
    realised: 'Realised',
    givenBack: 'Given back',
  },
  versus: {
    title: 'Mechanical vs me',
    /** Said on the block whenever there is nothing to compare (the brief: "says so on the block when empty"). */
    only: 'Compares only the simulator days on which the mechanical player placed a plan — none in this range.',
    days: (n: number): string => `Days the player placed a plan: ${String(n)}`,
    me: 'Me',
    player: 'Mechanical player',
  },
  speed: {
    title: 'Speed',
    analysisToPlan: 'Analysis → plan',
    planToSend: 'Plan → send',
    median: (duration: string, n: number): string => `median ${duration} (n ${String(n)})`,
  },
  exports: {
    csv: 'Save CSV',
    csvDone: 'Saved in',
    csvNone: 'No folder chosen — nothing was written.',
    csvRefused: (why: string): string => `Not saved: ${why}`,
    aiDone: (days: number): string => `${String(days)} days and the range’s statistics written in`,
    failed: (why: string): string => `Not done: ${why}`,
  },
  // STATS-1C group A (D-986) — FARSI_COPY_REVIEW §123, PROPOSED. «R نامعلوم» and «نمونه کم است» are his (the brief).
  expectancy: {
    title: 'Expectancy',
    mean: 'Expectancy per trade',
    interval: (low: string, high: string): ReactNode => `95% confidence interval ${low} to ${high}`,
    n: (n: number, withR: number): string => `n ${String(n)} · with an R ${String(withR)}`,
    unknownR: (n: number): string => `R unknown: ${String(n)}`,
    /** Below the minimum n the figure stays, marked (his A1, Q2) — not R2's «نمونه کم» that hides it. */
    small: 'small sample',
    winLoss: 'Average win · average loss',
    win: 'Average win',
    loss: 'Average loss',
    ratio: (money: string, r: string): ReactNode => `Ratio ${money} · in R ${r}`,
    noRatio: 'Ratio: needs a win and a loss',
    flat: (n: number): string => `Net exactly 0: ${String(n)}`,
    /** PLAYS-1C (D-1003): the tile's second line — the trades whose risk he typed afterwards, kept apart. */
    typedLater: 'Risk typed afterwards:',
  },
  /** The charts' unit chips (his Q1: dollars first) — named by the account's currency and R's symbol, not by words. */
  unit: { label: 'Show in' },
  rolling: {
    title: 'Expectancy over time',
    /** The chart's title is the question it answers (UI_DESIGN_SYSTEM §6). */
    question: 'Is my expectancy holding over my last 20 and last 50 trades?',
    w20: 'Last 20 trades',
    w50: 'Last 50 trades',
    notYet: (n: number, needed: number): string => `Drawn from ${String(needed)} closed trades — ${String(n)} so far.`,
    latest: 'latest',
  },
  /** A chart says the column under the pointer (UX-13 item 5) — §164, approved 2026-12-05. */
  pointer: {
    /** After a chart's question, its name for the keyboard. */
    hint: 'use ← and → to read each point',
    /** The rolling chart's column: the trade's number in close order. */
    trade: (k: number): string => `trade ${String(k)}`,
    /** A line with no value at that point — an R not known, never a money fallback. */
    unknown: 'not known',
  },
  plays: {
    title: 'By play',
    columns: { play: 'Play', winRate: 'Win rate', expectancy: 'Expectancy', net: 'Net' },
    // SETUP-BULK-1 (D-1188) — FARSI_COPY_REVIEW §171 rows 23–24, PROPOSED.
    afterClose: { title: 'Play named after the close', hint: 'These trades got their play after they closed — not evidence the play was chosen before the trade.' },
  },
  // STATS-1C group B (D-987) — §123, PROPOSED. «طبق پلن» and «R:R هدف» are his (the brief).
  kpi: {
    title: 'At a glance',
    winRate: 'Win rate',
    winRateValue: (pct: string, wins: number, n: number): ReactNode => `${pct} (${String(wins)} of ${String(n)})`,
    trades: 'Trades',
    tradesValue: (closed: number, open: number): string => `${String(closed)} closed · ${String(open)} open`,
    daily: 'Daily drawdown',
    total: 'Total drawdown',
    /** The worst measured day's use of the cap; `bound`: its low is an overlap's worst case, so it used at most this. */
    used: (bound: boolean, used: string, cap: string, pct: string): ReactNode => `${bound ? '≤ ' : ''}${used} of ${cap} (${pct})`,
    worstDay: (day: string): string => `worst day ${day}`,
    unmeasured: (n: number): string => `days not measured: ${String(n)}`,
    noneMeasured: (n: number): string => `no day measured — ${String(n)} without a reading`,
    off: 'off',
    /** R31 trailing is not measured on this page (D-987): said, not shown as a figure that may be too low. */
    trailing: 'of the balance peak — not measured here',
  },
  outcomes: {
    title: 'Outcomes',
    question: 'How did my closed trades end?',
    part: { win: 'Win', loss: 'Loss', breakeven: 'Breakeven', early_exit: 'Exit before target', outside_plan: 'Outside plan' },
    winRate: (pct: string, wins: number, n: number): ReactNode => `Win rate ${pct} (${String(wins)} of ${String(n)})`,
    count: (n: number, pct: string): ReactNode => `${String(n)} · ${pct}`,
  },
  daily: {
    title: 'Daily P&L',
    question: 'What did each day’s trades make, and where does the period stand?',
    bars: 'The day’s trades',
    line: 'Running total',
    total: 'period total',
  },
  trades: {
    title: 'Trades',
    summary: (n: number): string => `Closed trades (${String(n)})`,
    // UX-10B item 7 (D-1018) — FARSI_COPY_REVIEW §131, PROPOSED: the table's new columns, and its fold on the day's page.
    columns: {
      day: 'Day', time: 'Time', symbol: 'Symbol', side: 'Side', setup: 'Play', entry: 'Entry', stop: 'Stop', target: 'Target',
      net: 'Net', swap: 'Swap', commission: 'Commission', adherence: 'Per plan', rr: 'R:R target',
    },
    side: { LONG: 'Buy', SHORT: 'Sell' }, afterClose: 'after the close',
  },
  dayTrades: {
    summary: 'This day’s closed trades',
    none: 'No closed trade is filed on this day.',
    loadError: 'The trades could not be read.',
  },
}

export default en
