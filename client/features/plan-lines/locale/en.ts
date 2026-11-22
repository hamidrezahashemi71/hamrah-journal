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
}

export default words
