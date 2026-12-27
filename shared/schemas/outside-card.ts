import { z } from 'zod'

import { IdSchema, UtcStampSchema } from './primitives.ts'

/**
 * **A card born from outside text** (`outside_cards`, migration 0098, SCAN-2, D-1261) — which text, by its hash, and the
 * clocks it named. Written once in the create's own transaction, never updated.
 *
 * **Every CHECK of 0098's second table, mirrored exactly** (D-087): a schema stricter than a stored row would stop every
 * later backup, a looser one would fail in the middle of a restore (data-integrity-reviewer, 2026-12-27). The stamps are the
 * text's own and are never judged against each other or against now; each must be a time that exists.
 */
/** Pasted, from the plan folder, or SCAN-3's scan log — the last reserved: nothing writes it yet. */
export const OUTSIDE_SOURCES = ['PLAN_BLOCK', 'PLAN_FILE', 'SCAN_LOG'] as const

/** Whether the calendar day exists and the hour is 00–23: `2026-02-30` and hour 24 are read by `Date.parse` and are neither. */
const realClock = (text: string): boolean => {
  const clock = `${text.slice(0, 10)}T${text.slice(11, 19)}`
  const utc = new Date(`${clock}Z`)
  return !Number.isNaN(utc.getTime()) && utc.toISOString().startsWith(clock)
}

/** The broker's wall clock as the market snapshot writes it, `2026-12-23 09:58:45` — a space, no zone claimed. Not `BrokerTimeSchema`, whose form has a `T`. */
export const BrokerStampSchema = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, 'expected the broker’s clock as YYYY-MM-DD HH:MM:SS').refine(realClock, 'expected a real time')

/** The chat's own clock with its offset, `2026-12-23T11:29:10+03:30` — to 14:59 either way, and an instant SQLite can hold: year 9999 at most in UTC. */
export const ChatClockSchema = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-](?:0\d|1[0-4]):[0-5]\d$/, 'expected an instant with its offset')
  .refine(realClock, 'expected a real time').refine((text) => Date.parse(text) < Date.UTC(10_000, 0, 1), 'expected a year up to 9999')

/** The block's identity: the SHA-256 of its canonical text, lower-case hex. */
export const BlockShaSchema = z.string().regex(/^[0-9a-f]{64}$/, 'expected a SHA-256 in hex')

/** The snapshot a chat names — SCAN-3's own shape (its plan's §8.2). */
export const ScanIdSchema = z.string().regex(/^[0-9A-Za-z._:-]{1,80}$/, 'expected a scan’s id')

/** Seconds, as far apart as two four-digit years can be: nothing is refused for age (R4). */
export const AgeSecondsSchema = z.int().min(-400_000_000_000).max(400_000_000_000)

/** The block's own clocks and the age it had — each null when the text did not name it, or it could not be known. */
export const OUTSIDE_CLOCKS = {
  read_written_broker: BrokerStampSchema.nullable(),
  read_tick_broker: BrokerStampSchema.nullable(),
  m1_closed_broker: BrokerStampSchema.nullable(),
  m5_closed_broker: BrokerStampSchema.nullable(),
  chat_clock: ChatClockSchema.nullable(),
  /** The journal's broker time at its first read of the text, less `read_written_broker`. */
  age_seconds: AgeSecondsSchema.nullable(),
}

export const OutsideCardSchema = z.strictObject({
  card_id: IdSchema,
  source: z.enum(OUTSIDE_SOURCES),
  format_version: z.int().min(1).max(1_000_000),
  scan_id: ScanIdSchema.nullable(),
  block_sha256: BlockShaSchema.nullable(),
  ...OUTSIDE_CLOCKS,
  /** The paste, or the file's first read. */
  seen_at: UtcStampSchema,
}).superRefine((row, ctx) => {
  const say = (path: string, message: string): void => { ctx.addIssue({ code: 'custom', path: [path], message }) }
  if (row.source !== 'SCAN_LOG' && row.block_sha256 === null) say('block_sha256', 'a card from a block names the block')
  if (row.source === 'SCAN_LOG' && row.scan_id === null) say('scan_id', 'a card from the scan log names its scan')
  if (row.age_seconds !== null && row.read_written_broker === null) say('age_seconds', 'an age is measured from the read it names')
})
export type OutsideCard = z.infer<typeof OutsideCardSchema>
