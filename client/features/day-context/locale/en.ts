/**
 * «کانتکست روز» and the size's weight (CTX-1, D-559, D-560) — `FARSI_COPY_REVIEW.md` §63. Weights and percentages stay
 * Latin digits; his note is his own words, in whichever language he types it.
 */
const en = {
  title: 'Day context',
  context: { UP: 'Up', DOWN: 'Down', RANGE: 'Range' },
  unset: 'Not set',
  note: 'Why? (optional)',
  set: 'Set',
  cancel: 'Cancel',
  pastDay: 'Only the current day’s context can be set.',
  noClock: 'Not yet: the broker’s clock has not been measured for this account. Sync a day with MetaTrader first.',
  saveError: 'Not saved — try again.',
  /** SIG-A's 09:30 proposal (D-855) — §102: «پیشنهاد: ترند صعودی (0.77 · 11.9 ATR)» and its one-click accept. */
  proposal: {
    lead: 'Proposal:',
    labels: { UP: 'trend up', DOWN: 'trend down', RANGE: 'range' },
    unknown: 'unknown (fewer than 60 M5 bars)',
    accept: 'Accept',
    /** The symbol it read and the two figures, left to right in both languages: «(XAUUSD · 0.77 · 11.9 ATR)». */
    figures: (symbol: string, ratio: string, move: string): string => `(${symbol} · ${ratio} · ${move} ATR)`,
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
    /** PLAN-3 (D-837): the grade is w's one source for the context and the news — §100. */
    grade: 'Grade',
    news: 'News',
    drawdown: 'Drawdown',
    total: 'w',
    alignment: { WITH: 'with the context', RANGE: 'range day', AGAINST: 'against the context', UNSET: 'context not set' },
    newsNone: 'no release near',
    newsEvent: (currencies: string): string => `high-impact ${currencies} within 30 min`,
    newsUnknown: 'unknown — calendar not read',
    drawdownOff: 'not in drawdown',
    drawdownOn: 'in drawdown (rule 15c)',
    drawdownInside: 'already in the per-trade limit',
    drawdownUnknown: 'unknown — guard not reading',
    gradeNone: 'no grade',
    unsetReminder: 'Day context not set — weight 1.00.',
    unknownWeights: 'The weights could not be read — no size until they are.',
  },
}

export default en
