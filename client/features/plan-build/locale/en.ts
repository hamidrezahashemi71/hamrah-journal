/**
 * «ساخت #plan» from a scenario (PLAN-3, D-835…D-839) — `FARSI_COPY_REVIEW.md` §100. Figures stay Latin; a level's name
 * is the morning card's own (`AI_CHAT_WORDS.morning.sources`), passed in.
 */
const en = {
  /** One per morning zone and side — the side is his press, never guessed (owner's ruling 2026-10-30). */
  zone: { LONG: '#plan Buy', SHORT: '#plan Sell' },
  scenario: 'Make #plan',
  reading: 'Reading the price pack…',
  failed: (why: string): string => `Plan not built — ${why}`,
  refusal: {
    NO_ANSWER: 'the answer is not in the journal.',
    NO_SCENARIO: 'the answer has no scenario or zone left to build.',
    NO_LOGIN: 'the broker’s clock has not been measured for this account.',
    NO_SYMBOL: 'this account has no definition of the symbol.',
    NO_BARS: 'MetaTrader’s bars were not read.',
    NO_PREP: 'this prep card’s levels are not in the journal.',
    UNREACHABLE: 'the journal did not answer.',
  },
  /** The prep indicator's opening range, named beside a prep plan's entry (PREP-1, §115). */
  prepLevel: { OR_HIGH: 'OR high (01:00–09:30)', OR_LOW: 'OR low (01:00–09:30)' },
  /** The label beside each prefilled figure (P2). */
  source: {
    level: (name: string): string => `from ${name}`,
    packBar: 'from the price pack (H1)',
    stop: (k: string, family: string): string => `zone edge + ATR×${k} (${family})`,
    nextLevel: (name: string): string => `next level: ${name}`,
    measuredMove: (from: string, to: string): string => `measured move 1× (${from} → ${to})`,
    panel: 'panel',
    manual: 'manual',
    rule: (reason: string): string => `rule: ${reason}`,
    /** The form's target while it follows entry and stop (UX-8 A3, §121). */
    auto1r: 'auto 1R',
  },
  /** The 2R price, a small line under the target box — shown, never stored (UX-8 A3, §121). */
  twoR: (price: string): string => `2R: ${price}`,
  gap: {
    NOT_IN_PACK: (figure: string): string => `The scenario’s price ${figure} is in no bar of the price pack — type the entry.`,
    NO_ATR: 'No stop: fewer than 14 closed M5 bars to measure ATR.',
    NOT_POSITIVE: 'No stop: the buffer would put it below zero.',
    NO_NEXT_LEVEL: 'No target: the price pack has no next level.',
    AFTER_TRIGGER: 'Entry, stop and target after the trigger — their approximate figures are in the plan’s text.', // §121 (UX-8 A1)
  },
  atrHint: 'ATR: the mean range of the last 14 closed M5 bars (high − low).',
  /** A prep level's plan whose «از تحلیل» was moved off its prep card before the first save (N3, §122). */
  prepLink: 'This plan was made from a prep level and waits for its trigger — keep «From analysis» on the prep card it was made from (automatic prep 09:30).',
  grade: {
    label: 'Plan grade',
    line: (grade: string): string => `Plan grade: ${grade}`,
    reason: {
      WITH: 'with the structure', RANGE: 'range', AGAINST: 'against', NEWS: 'near news', AGAINST_NEWS: 'against, near news', UNSET: 'no structure',
      // UX-8 A4 (§121): a prep level, by where it stands against the 09:30 close.
      AHEAD_NEAREST: 'the nearest level in the trend’s path', AHEAD_FURTHER: 'the second level in the path', BEHIND: 'behind the price',
      NO_ROOM: 'structural room under 1R',
    },
    proposal: (grade: string, why: string): string => `Claude proposes ${grade} — ${why}`,
  },
  rules: {
    title: 'Execution rules',
    invalidation: {
      M5_CLOSE_BEYOND: { LONG: (level: string): string => `Invalidation: an M5 close below ${level}`, SHORT: (level: string): string => `Invalidation: an M5 close above ${level}` },
      TRADES_BEYOND: { LONG: (level: string): string => `Invalidation: a trade below ${level}`, SHORT: (level: string): string => `Invalidation: a trade above ${level}` },
    },
    at1r: { BREAKEVEN: (price: string): string => `At 1R (${price}): break-even`, PARTIAL_BREAKEVEN: (price: string): string => `At 1R (${price}): partial + break-even` },
    leg2: { FRESH_M5_SIGNAL: 'Leg 2: only with a fresh M5 signal in direction', NONE: 'Leg 2: none' },
    exitBy: (time: string): string => `Out by ${time}`,
  },
  entryFar: (multiple: string): string => `Entry far from the plan’s level (${multiple}×ATR)`,
  settings: {
    title: 'Plan rules',
    stop: { SP2L: 'Stop buffer SP2L (×ATR)', BLSH: 'Stop buffer BLSH (×ATR)', TREND: 'Stop buffer TREND (×ATR)' },
    entryFar: 'Entry far from level — more than (×ATR)',
    error: 'A multiple between 0.10 and 5.00.',
  },
}

export default en
