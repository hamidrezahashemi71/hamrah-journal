import type { ReactNode } from 'react'

/**
 * **«آیین پیش‌بازار», his identity and the one-setup challenge** (SMB7-C) — `FARSI_COPY_REVIEW.md` §116, APPROVED by the owner, 2026-11-20. The
 * steps' names are `playbook/MARKET_PREP.md`'s stages; figures stay Latin (P1). Never «کانتکست» in Farsi: the day's
 * call is its structure (D-934, `structure-rename.test.ts`).
 */
const en = {
  /** The day's top row, before he opens the flow. */
  offer: 'Pre-market routine — 5 steps',
  start: 'Start routine',
  /** A routine he left part-way: the same flow, from where he was. */
  resume: 'Continue routine',
  /** S4: the first allowed signal candle — a hint, never a block. */
  deadline: (time: string): string => `by ${time} broker`,
  done: (time: string): string => `Pre-market routine done — ${time}`,
  doneSkipped: (steps: string): string => ` · skipped: ${steps}`,
  skippedStep: { MORNING: 'morning card', SILENCE: 'five minutes of silence' },
  /** Between the items of a list: the language's own comma. */
  separator: ', ',
  progress: (n: number, of: number): string => `Step ${String(n)} of ${String(of)}`,
  titles: {
    BEFORE_CHART: 'Before the chart',
    STRUCTURE: 'The day’s structure',
    SCENARIOS: 'Scenarios and plan cards',
    MORNING: 'Double-check with AI',
    SILENCE: 'Five minutes of silence',
  },
  /** His sentence, quoted, at the flow's start (S6). */
  identity: (text: string): string => `«${text}»`,
  identityMissing: 'No identity sentence yet — write it in Settings › Account › «Identity and challenge».',
  // `halved` is the word «(half)» below, or null: the budget's figure stands apart from it so the Farsi line can isolate it.
  account: (budget: string, halved: string | null, daily: string, total: string, half: string): ReactNode =>
    `Account: today’s budget ${budget}${halved === null ? '' : ` ${halved}`} · to the daily limit ${daily} · to the total limit ${total} · half risk (3% from peak): ${half}`,
  accountUnknown: 'Account: unknown — the guard is not watching this account',
  halved: '(half)',
  yes: 'yes',
  no: 'no',
  newsHeading: 'Today’s high-impact news — ±15 minutes, no orders:',
  newsLine: (broker: string, local: string, name: string, currency: string): string => `${broker} broker (${local} yours) — ${name} ${currency}`,
  newsNone: 'No high-impact news today',
  newsUnknown: 'News: unknown — the calendar has not been read',
  mood: 'Morning mood:',
  seen: 'Seen',
  structure: {
    reading: (label: string): string => `Today’s structure: ${label}`,
    noReading: 'No automatic prep today — say the structure yourself.',
    proposal: (label: string, ratio: string, move: string): string => `SIG-A: ${label} · ${ratio} · ${move} ATR`,
    called: (label: string): string => `Your call: ${label}`,
    confirm: 'Confirm',
    change: 'Change',
    labels: { UP: 'up', DOWN: 'down', RANGE: 'range' },
    strengthAsk: 'How strong is the trend?',
    strengthMove: (move: string): string => `move ${move} × ATR`,
    strength: { STRONG: 'Strong', WEAK: 'Weak' },
  },
  scenarios: {
    plans: (n: number): string => `Today’s plan cards: ${String(n)} — 2 to 3`,
    levels: 'A plan from a prep level:',
    noLevels: 'No prep levels today — build plans with «Make a plan» on an analysis.',
    lineLabel: 'What keeps me out (No-Trade)',
    linePrefill: 'No-Trade: mid-range / against the day / after an E-Gap',
    write: 'Record the No-Trade line',
    written: 'No-Trade line recorded ✓',
    next: 'Next',
  },
  morning: {
    ask: 'The morning card checks your prep — optional, never automatic.',
    make: 'Morning card',
    making: 'Writing…',
    made: 'Morning card written.',
    skip: 'Skip',
  },
  silence: { ask: 'Close the chart. Five minutes of nothing.', skip: 'Skip' },
  /** The keys, under each step — `back` the arrow that steps back on this page, as the context questions'. */
  keys: (back: string): string => `1 / 2 / 3 choose · ${back} back · Esc later`,
  later: 'Later',
  saved: 'Pre-market routine recorded.',
  noTradeSaved: 'No-Trade line recorded.',
  saveError: 'Not saved — your place is kept; try again.',
  /** Settings › Account (S6, S7). */
  settings: {
    title: 'Identity and challenge',
    identity: 'Trading identity (one sentence)',
    identityHint: 'For example: I am a trader who executes only a written plan.',
    identityError: 'One sentence: one line, at most 200 characters',
    challenge: '30-day one-play challenge',
    challengeFrom: (day: string): string => `From ${day} — 30 days, only the plays on this account’s list`,
    challengeStarts: 'Starts today once saved',
    noList: 'This account has no play list — set one in «Prop rules»; until then the challenge counts nothing.',
  },
  /** Atop «آمار» (S6, S7, R4). */
  stats: {
    identity: (text: string): string => `Identity: «${text}»`,
    challenge: (day: number, adherent: number): string => `One-play challenge: day ${String(day)} of 30 · kept ${String(adherent)}`,
    over: (adherent: number): string => `One-play challenge over: kept ${String(adherent)} of 30`,
    broken: (days: string): string => ` · broken: ${days}`,
    noList: 'One-play challenge: this account has no play list — nothing is counted',
  },
}

export default en
