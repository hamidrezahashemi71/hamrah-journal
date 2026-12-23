/**
 * «ساختار روز» and the size's weight (CTX-1, D-559, D-560) — `FARSI_COPY_REVIEW.md` §63; «کانتکست» became «ساختار», and
 * "context" "structure", by his SMB7 ruling 5a (§114, D-934) — "context" now names a #trade's five questions alone.
 * Weights and percentages stay Latin digits; his note is his own words, in whichever language he types it.
 */
const en = {
  title: 'Day structure',
  context: { UP: 'Up', DOWN: 'Down', RANGE: 'Range' },
  unset: 'Not set',
  note: 'Why? (optional)',
  set: 'Set',
  cancel: 'Cancel',
  pastDay: 'Only the current day’s structure can be set.',
  noClock: 'Not yet: the broker’s clock has not been measured for this account. Sync a day with MetaTrader first.',
  saveError: 'Not saved — try again.',
  /** DAY-SYMBOLS-1 (D-1218) — §180, PROPOSED: a symbol's row's name, a call from before the symbols, a symbol not defined. */
  rowName: (symbol: string): string => `Day structure of ${symbol}`,
  everySymbol: 'All symbols',
  notDefined: 'This symbol is not defined on the account.',
  /** SIG-A's 09:30 proposal (D-855) — §102: «پیشنهاد: ترند صعودی (0.77 · 11.9 ATR)» and its one-click accept. */
  proposal: {
    lead: 'Proposal:',
    labels: { UP: 'trend up', DOWN: 'trend down', RANGE: 'range' },
    unknown: 'unknown (fewer than 60 M5 bars)',
    accept: 'Accept',
    /** The symbol it read and the two figures, left to right in both languages: «(XAUUSD · 0.77 · 11.9 ATR)». */
    figures: (symbol: string, ratio: string, move: string): string => `(${symbol} · ${ratio} · ${move} ATR)`,
  },
  /** «بررسی دوبارهٔ ساختار» (UX-10B item 8, D-1019) — §131, APPROVED 2026-11-20. «وصف جلسه تا اینجا، نه پیش‌بینی» is his. */
  recheck: {
    action: 'Re-check the structure',
    measuring: 'Measuring the last 102 closed M5 bars…',
    lead: (bars: number, through: string | null): string => (through === null ? `Re-check (${String(bars)} closed M5 bars):` : `Re-check (${String(bars)} closed M5 bars, to ${through} broker time):`),
    caveat: 'a description of the session so far, not a forecast',
    close: 'Close',
    changed: 'A new bar closed and the reading moved — this is the new one.',
    callChanged: 'The day’s structure changed in the meantime — nothing was adopted.',
    history: 'from the re-check',
    reason: {
      SIM: 'Not available in the simulator.',
      NOT_WATCHED: 'The guard is not watching this account.',
      NOT_TODAY: 'Only the current day can be re-checked.',
      NO_CLOCK: 'The broker’s clock has not been measured for this account.',
      NO_PROPOSAL: 'The 09:30 proposal is not in yet.',
      NO_SYMBOL: 'The proposal’s symbol is not defined on this account.',
      NO_BARS: 'MetaTrader’s bars could not be read.',
      OLD_CONNECTOR: 'The connector is too old to serve these bars.',
    },
  },
  /** «پیشنهاد از آمار» beside his v1 weight (v2): it fills the box, and he saves it or not. */
  suggestion: {
    bucket: { RANGE: 'range', AGAINST: 'against' },
    offer: (bucket: string, weight: string, n: string): string => `Suggested by your trades for ${bucket}: ${weight} (n=${n})`,
  },
  /** The size's weight readout, beside the calculator's and the panel's lots. */
  weight: {
    baseRisk: 'Base risk',
    weightedRisk: 'Weighted risk',
    /** PLAN-3 (D-837): the grade is w's one source for the structure and the news — §100. */
    grade: 'Grade',
    news: 'News',
    drawdown: 'Drawdown',
    total: 'w',
    alignment: { WITH: 'with the structure', RANGE: 'range day', AGAINST: 'against the structure', UNSET: 'structure not set' },
    newsNone: 'no release near',
    newsEvent: (currencies: string): string => `high-impact ${currencies} within 30 min`,
    newsUnknown: 'unknown — calendar not read',
    drawdownOff: 'not in drawdown',
    drawdownOn: 'in drawdown (rule 15c)',
    drawdownInside: 'already in the per-trade limit',
    drawdownUnknown: 'unknown — guard not reading',
    gradeNone: 'no grade',
    unsetReminder: 'Day structure not set — weight 1.00.',
    unknownWeights: 'The weights could not be read — no size until they are.',
  },
}

export default en
