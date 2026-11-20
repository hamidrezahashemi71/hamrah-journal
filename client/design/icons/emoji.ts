/**
 * **The emoji the app uses as glyphs** (ICON-1, D-1049) — beside the words, never instead of them (law 1). Not words,
 * so not in a locale: the same in both languages. Kept as emoji (the system's font draws them); drawn twins are a later
 * choice of his, not made here. Today: the trade-context flow's answers and questions (SMB7 ruling 5b, §114 Q4).
 */
export const EMOJI = {
  thumbsUp: '👍',
  thumbsDown: '👎',
  shrug: '🤷',
  calendar: '📅',
  barChart: '📊',
  bank: '🏦',
  newspaper: '📰',
  flexedBiceps: '💪',
} as const

export type EmojiName = keyof typeof EMOJI
