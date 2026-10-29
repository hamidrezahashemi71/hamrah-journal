import { z } from 'zod'

/**
 * **The morning card's machine block, as both sides read it** (AI-1B, D-805…D-807). Pure.
 *
 * Claude writes the card once as one fenced `morning` block — a Farsi narrative and 2–3 zones, each naming one of the
 * candidate sources the journal computed from the bars, its prices **as strings** copied from the pack. The server
 * checks every price against the pack before any card is written (`server/domain/ai/morning-card.ts`); the box reads
 * the same block back to offer «ساخت #plan» per zone. One schema, no versions.
 */
export const MORNING_FENCE = /```morning[ \t]*\r?\n([\s\S]*?)\r?\n```/

/**
 * Where a zone comes from — computed in code, never by Claude: yesterday's broker-day high and low, today's closed
 * hours since broker midnight, and the one level the last 48 closed H1 bars touched most (D-806).
 */
export const ZONE_SOURCES = ['PREV_DAY_HIGH', 'PREV_DAY_LOW', 'SESSION_HIGH', 'SESSION_LOW', 'TESTED_HIGH', 'TESTED_LOW'] as const
export type ZoneSource = (typeof ZONE_SOURCES)[number]

/** His card's Farsi for each source — FARSI_COPY_REVIEW §93, PROPOSED. The ×N is added beside a tested level. */
export const ZONE_SOURCE_FA: Readonly<Record<ZoneSource, string>> = {
  PREV_DAY_HIGH: 'سقف دیروز',
  PREV_DAY_LOW: 'کف دیروز',
  SESSION_HIGH: 'سقف امروز تا الان',
  SESSION_LOW: 'کف امروز تا الان',
  TESTED_HIGH: 'سقف آزموده‌شده روی H1',
  TESTED_LOW: 'کف آزموده‌شده روی H1',
}

const Price = z.string().trim().min(1).max(24)

export const MorningZoneSchema = z.strictObject({
  source: z.enum(ZONE_SOURCES),
  level: Price,
  low: Price,
  high: Price,
})
export type MorningZone = z.infer<typeof MorningZoneSchema>

export const ZONES_MIN = 2
export const ZONES_MAX = 3

export const MorningBlockSchema = z.strictObject({
  narrative: z.string().trim().min(1).max(3000),
  zones: z.array(MorningZoneSchema).min(ZONES_MIN).max(ZONES_MAX),
})
export type MorningBlock = z.infer<typeof MorningBlockSchema>

/** The block of an answer, or null when there is none or it does not read. */
export function parseMorningBlock(answer: string): MorningBlock | null {
  const block = MORNING_FENCE.exec(answer)?.[1]
  if (block === undefined) return null
  let json: unknown
  try {
    json = JSON.parse(block)
  } catch {
    return null
  }
  const parsed = MorningBlockSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/**
 * **The mark that a day's morning card was asked for** (D-807): the question row the server writes before the call,
 * `⟨کارت صبح⟩ XAUUSD`. No column holds "ran today" — the day's thread holding this row is the fact, so no migration.
 * A question he types may not begin with it (`AiQuestionSchema`), so the mark cannot be forged from the box.
 */
export const MORNING_MARK = '⟨کارت صبح⟩'

export const morningQuestion = (symbol: string): string => `${MORNING_MARK} ${symbol}`

/** The symbol a morning question names, or null when the text is not one. */
export function morningSymbolOf(question: string): string | null {
  if (!question.startsWith(`${MORNING_MARK} `)) return null
  const symbol = question.slice(MORNING_MARK.length + 1).trim()
  return symbol === '' ? null : symbol
}
