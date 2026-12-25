/**
 * «نمایش روی چارت» beside an open #plan's ★ (PLAN-LINES-1, D-961; the «…» held it until UX-10A item 9) — `FARSI_COPY_REVIEW.md`
 * §118, **APPROVED** 2026-11-12 (D-963); its tooltip's state, §129, PROPOSED. «Hamrah Prep» draws a marked plan's entry, stop
 * and target on the MetaTrader chart. Since UX-11 item 3 (D-1067) each line is switched on its own in «پنل پلن‌ها», and the
 * icon can read "partly" — §142, **APPROVED** 2026-11-22.
 */
const words = {
  show: 'Show on chart',
  /** The tooltip's second line: whether it is on now. */
  on: 'On',
  off: 'Off',
  /** …or which of its lines are drawn, while some are switched off (UX-11 item 3). */
  partly: (drawn: string): string => `Partly: ${drawn}`,
  /** …or none of them, when an edit took away the one price left switched on. */
  nothingDrawn: 'On, but none of its lines is drawn',
  error: 'Show on chart was not saved.',
  /** The three lines, as the panel's figures above them name their prices. */
  line: { entry: 'Entry', stop: 'Stop', target: 'Target' },
  /** «پنل پلن‌ها»: the row of switches under a plan's figures (UX-11 item 3, D-1067). */
  panel: {
    /** Its first cell, under the size. */
    chart: 'Chart',
    /** The row's name, read aloud. */
    group: 'Lines on the chart',
    /** Each switch's name, read aloud — `aria-pressed` says whether it is on. */
    lineOn: { entry: 'Entry line on the chart', stop: 'Stop line on the chart', target: 'Target line on the chart' },
  },
  /**
   * «سطوح» (CHART-1): why a line of his paste was not read, under that line in the box. Row 37 of `FARSI_COPY_REVIEW.md`
   * §157, **APPROVED** 2026-12-03 — the parser's `longLabel` (`shared/chart-levels/parse.ts`): a meaning longer than the
   * table keeps is never cut, the line stays in the box. Its siblings (rows 5–9) come with the panel (session 3).
   */
  reason: {
    longLabel: (max: string): string => `the meaning is longer than ${max} characters`,
    /** §157 rows 5–9 (CHART-1C): a heading (no digit at all), no price where the line starts, finer than the symbol's scale, a range of one price, past the ceiling. */
    heading: 'a heading — no price',
    noPrice: 'no price at the start of the line',
    finer: (symbol: string, decimals: string): string => `finer than ${symbol}’s ${decimals} decimals`,
    sameEdges: 'the range’s two prices are the same',
    tooMany: (max: string): string => `more than ${max} levels today for this symbol`,
  },
  /** «پنل پلن‌ها»'s three tabs (§157 row 1; ruled 2026-11-25 17:27). */
  tabs: { plans: 'Plans', levels: 'Levels', indicator: 'Indicator' },
  /** «سطوح» — his levels for the chart (§157 rows 2–4, 10–18; D-1133). */
  levels: {
    box: 'Levels — type or paste: a price or a range, then its meaning',
    keys: 'Enter puts them on the chart · Shift+Enter a new line',
    unread: (n: number): string => `${String(n)} line(s) not read — correct them here, then Enter`,
    /** Under the box and as a toast, after a paste or a typed level is saved (D-1234, §182 row 12). */
    saved: (n: number, symbol: string): string => `${String(n)} level(s) saved under ${symbol}`,
    onChart: (n: number): string => `On the chart (${String(n)})`,
    drawn: (n: number, total: number, age: string): string => `drawn ${String(n)} of ${String(total)} · ${age} ago`,
    removeAll: 'Remove all',
    removeOne: (price: string): string => `Remove ${price}`,
    removed: (n: number): string => `${String(n)} level(s) removed`,
    undo: 'Undo',
    keep: 'Keep after today',
    kept: 'kept',
    empty: 'No level today. Paste your levels here — each line a price or a range and its meaning.',
    notSaved: 'The levels were not saved — they are still in the box.',
    notRunning: (last: string): string => `HamrahPrep is not seen on this account’s charts (last ${last}) — your levels are kept and drawn when it runs.`,
    /** The symbol picker's name, shown with two instruments or more — §158 row 4, APPROVED 2026-12-03. */
    symbol: 'Symbol',
  },
  /** A level's kind — its colour and style on the chart only (§157 row 15); keyed by the schema's kinds, lower-cased. */
  kind: { none: 'Level', resistance: 'Resistance', support: 'Support', zone: 'Zone', note: 'Note' },
  /** «اندیکاتور» (§157 rows 19–29; D-1134): the charts it runs on, its switches by its own declaration. A write of the levels' rows that did not reach the journal says row 29's words too. */
  ind: {
    charts: 'On the charts',
    row: (symbol: string, timeframe: string, version: string, age: string): string => `${symbol} ${timeframe} · ${version} · ${age} ago`,
    silent: (age: string): string => `not answering for ${age}`,
    stopped: (at: string): string => `removed ${at}`,
    notSeen: 'HamrahPrep 1.03 has not run on this account’s charts yet — its switches appear here once it does.',
    fromInput: 'as the indicator’s input',
    reset: 'Back to the indicator’s inputs',
    /** Row 23: the tab's groups by the items' own types — the switches, then the colours («Alert» has no group: grouping by a key would name the indicator's switches here, C14). */
    shows: 'What the chart shows',
    colours: 'Colours',
    notSaved: 'The setting was not saved — it is as it was.',
  },
  /**
   * The names of the items the journal knows, by the indicator's own keys (§157 rows 24–27) — a choice as `<key>_<value>`.
   * Any other item keeps the indicator's English label; the prep's (PDH / PDL, OR, RN, MM) are his own Latin words.
   */
  item: {
    day_hl: 'Today’s high and low (live)',
    plans: 'Plans’ lines',
    levels: 'My levels',
    corner: 'Corner label',
    level_text: 'Level text on the chart',
    level_text_typed: 'as typed',
    level_text_price: 'price only',
    alert_near: 'Alert near a prep level',
    alert_atr5_h: 'Distance × ATR(14, M5)',
  } satisfies Readonly<Record<string, string>>,
}

export default words
