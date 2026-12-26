import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema, SymbolSchema } from './primitives.ts'
import { ContextProposalRowSchema } from './signal.ts'

/**
 * **The day's context** (CTX-1, migration 0033, D-559): his one call per account per broker day — up, down or range —
 * kept as every call he made. The latest row of a day is its context; no row is «تعیین نشده».
 *
 * Each rule below is one the table holds too, under the name given — a restore inserts what this schema passed (D-087).
 */

/** `day_context_is_known`: UP «صعودی» · DOWN «نزولی» · RANGE «رنج». */
export const DayContextValueSchema = z.enum(['UP', 'DOWN', 'RANGE'])
export type DayContextValue = z.infer<typeof DayContextValueSchema>

export const CONTEXT_NOTE_MAX = 120

/** `day_context_note_is_one_short_line`: at most 120 characters, no space at either end, may be empty. */
export const ContextNoteSchema = z
  .string()
  .refine((text) => Array.from(text).length <= CONTEXT_NOTE_MAX, `expected at most ${String(CONTEXT_NOTE_MAX)} characters`)
  .refine((text) => text === text.trim() && !/[\0\n\r]/.test(text), 'expected one line with no space at either end')

/**
 * `day_context_source_is_known` (0075, UX-10B, D-1019): where a call came from — OWNER his press of a choice or the
 * routine's «تأیید», PROPOSAL his «پذیرفتن» of the 09:30 proposal, RECHECK his «پذیرفتن» of a re-check.
 */
export const DayContextSourceSchema = z.enum(['OWNER', 'PROPOSAL', 'RECHECK'])
export type DayContextSource = z.infer<typeof DayContextSourceSchema>

/** Finer than a millisecond: `Date.parse` truncates it and the table's `unixepoch(…, 'subsec')` rounds it, so the two could disagree. */
const FINER_THAN_A_MILLISECOND = /\.\d{4,}/

/**
 * One call, as the table holds it. `source` is null only on a call made before 0075, and `measured_at` is the moment an
 * adopted re-check measured: `day_context_measured_only_on_a_recheck` and `day_context_measured_before_set`, judged here
 * too so a damaged backup is refused before a restore touches anything (D-087).
 *
 * **`symbol`** (0095, DAY-SYMBOLS-1, D-1216): the instrument the call is about. Null only on a call from before 0095 whose
 * symbol the journal could not prove, or one an older backup puts back — "every symbol of its day", which is what every
 * call meant before. A restore runs no resolver (D-1217), so a file from before 0095 restores its calls null.
 */
export const DayContextSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  day: LocalDaySchema,
  context: DayContextValueSchema,
  set_at: IsoInstantSchema,
  note: ContextNoteSchema,
  source: DayContextSourceSchema.nullable().default(null),
  measured_at: IsoInstantSchema.nullable().default(null),
  symbol: SymbolSchema.nullable().default(null),
}).superRefine((call, ctx) => {
  if ((call.source === 'RECHECK') !== (call.measured_at !== null)) {
    ctx.addIssue({ code: 'custom', path: ['measured_at'], message: 'a measured moment stands on a re-check, and on every re-check' })
  }
  if (call.measured_at !== null && Date.parse(call.measured_at) > Date.parse(call.set_at)) {
    ctx.addIssue({ code: 'custom', path: ['measured_at'], message: 'a re-check is measured at or before its adoption' })
  }
  if (call.measured_at !== null && (FINER_THAN_A_MILLISECOND.test(call.measured_at) || FINER_THAN_A_MILLISECOND.test(call.set_at))) {
    ctx.addIssue({ code: 'custom', path: ['measured_at'], message: 'a re-check and its adoption are kept to the millisecond' })
  }
})
export type DayContext = z.infer<typeof DayContextSchema>

/**
 * What the header sends: the call, his reason, where it came from, and the symbol it is about (0095, D-1216 — always
 * named). The day is the route's and the instant the server's — an adopted re-check's measured moment included: the
 * browser never sends one.
 */
export const DayContextInputSchema = z.strictObject({ context: DayContextValueSchema, note: ContextNoteSchema, source: DayContextSourceSchema, symbol: SymbolSchema })
export type DayContextInput = z.infer<typeof DayContextInputSchema>

/**
 * **Why a re-check gave no reading** (UX-10B item 8, D-1019): the simulator; the guard not watching this account; not the
 * current broker day; the broker's clock not measured; no 09:30 proposal yet; its symbol not defined on the account; the
 * bars not read; a connector too old to serve them.
 */
export const RecheckRefusalSchema = z.enum(['SIM', 'NOT_WATCHED', 'NOT_TODAY', 'NO_CLOCK', 'NO_PROPOSAL', 'NO_SYMBOL', 'NO_BARS', 'OLD_CONNECTOR'])
export type RecheckRefusal = z.infer<typeof RecheckRefusalSchema>

/**
 * **What a re-check measured** — stored nowhere. `label` null is «نامعلوم»: fewer than 60 closed M5 bars. `through` is the
 * last bar's closing time on the broker's clock, HH:MM.
 */
export const RecheckAnswerSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    symbol: z.string().min(1),
    label: DayContextValueSchema.nullable(),
    ratio_bp: z.int().nullable(),
    move_atr_hundredths: z.int().nullable(),
    m5_bars: z.int().nonnegative(),
    through: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
    measured_at: IsoInstantSchema,
  }),
  z.strictObject({ ok: z.literal(false), reason: RecheckRefusalSchema }),
])
export type RecheckAnswer = z.infer<typeof RecheckAnswerSchema>

/** A day's calls as the header reads them: every row in the order made, and whether he may make another today. */
export const DayContextsViewSchema = z.strictObject({
  day: LocalDaySchema,
  rows: z.array(DayContextSchema),
  /**
   * Null when he may set it; otherwise why not — only the current broker day takes a call (D-559), and an account bound
   * to MetaTrader whose clock was never measured has no broker day to file one under yet.
   */
  refused: z.enum(['NOT_TODAY', 'NO_CLOCK']).nullable(),
  /** The day's 09:30 proposal (SIG-A, D-855) — never the context in force; null when none was made. */
  proposal: ContextProposalRowSchema.nullable(),
  /**
   * **The day's symbols, the day's own first** (DAY-SYMBOLS-1, D-1216): each takes its own call. Empty only for an account
   * that defines no instrument — it takes no call.
   */
  symbols: z.array(SymbolSchema),
  /**
   * Whether the account defines more than one instrument (GATE 4b's rider, D-1250): the header's row then names its symbol
   * on a day of one symbol too. An account with one instrument has nothing to tell apart.
   */
  several_defined: z.boolean(),
})
export type DayContextsView = z.infer<typeof DayContextsViewSchema>
