import { BlockShaSchema, BrokerStampSchema, ChatClockSchema, ScanIdSchema } from '../schemas/outside-card.ts'
import { INVALIDATION_KINDS } from '../schemas/plan-rules.ts'
import { ORDER_TYPES } from '../schemas/order-type.ts'
import { SymbolSchema } from '../schemas/primitives.ts'
import { ReasonSchema } from '../schemas/plan-cancel.ts'
import { hasForbidden, isPlainAscii, linesOf, pieceOf, withinBound } from './outside-text.ts'
import type { BlockRefusal, RefusedWhy } from './plan-block-refusal.ts'
import { sha256Hex } from './sha256.ts'

/**
 * **«HAMRAH-PLAN», read** (SCAN-2, D-1264; `PLAN_BLOCK.md` is its document) — a text copied from a chat, or a file of the plan
 * folder. Pure, and it never throws.
 *
 * **Whole or nothing**: one line that does not read refuses the block, naming the line. A figure is never guessed, converted or
 * rounded. What a figure means for the symbol, the account and the clock is `plan-block-seed.ts`'s; what makes a good plan is the
 * form's, exactly as for one he typed.
 */
export const BLOCK_VERSIONS = [1, 2] as const
export type BlockVersion = (typeof BLOCK_VERSIONS)[number]

interface KeyRule {
  /** What the value looks like, as a refusal shows it. */
  readonly form: string
  readonly reads: (value: string) => boolean
  /** His own words, where Farsi stands: only what `hasForbidden` names is refused. */
  readonly words?: true
}

const oneOf = (options: readonly string[]): KeyRule => ({ form: options.join(' | '), reads: (value) => options.includes(value) })
const PRICE: KeyRule = { form: '3611.00', reads: (value) => /^\d+(?:\.\d+)?$/.test(value) }
const LOTS: KeyRule = { form: '0.10', reads: (value) => /^\d{1,14}\.\d{2}$/.test(value) && /[1-9]/.test(value) }
const STAMP: KeyRule = { form: 'YYYY-MM-DD HH:MM:SS', reads: (value) => BrokerStampSchema.safeParse(value).success }
const SHORT_NAME: KeyRule = { form: '1–24', reads: (value) => value.length <= 24 }

const V1 = {
  symbol: { form: 'XAUUSD', reads: (value: string) => SymbolSchema.safeParse(value).success },
  side: oneOf(['LONG', 'SHORT']),
  entry: PRICE,
  stop: PRICE,
  target: PRICE,
  order_type: oneOf(ORDER_TYPES),
  play: SHORT_NAME,
  play_version: SHORT_NAME,
  structural_cancel: PRICE,
  structural_cancel_reason: { form: '1–200', reads: (value: string) => ReasonSchema.safeParse(value).success, words: true },
  expiry_broker: { form: 'YYYY-MM-DD HH:MM:00', reads: (value: string) => STAMP.reads(value) && value.endsWith(':00') },
  invalidation_kind: oneOf(INVALIDATION_KINDS),
  invalidation_level: PRICE,
  note: { form: '', reads: () => true, words: true },
} as const satisfies Record<string, KeyRule>

const V2 = {
  ...V1,
  target_2: PRICE,
  lots: LOTS,
  lots_1: LOTS,
  lots_2: LOTS,
  login: { form: '12345678', reads: (value: string) => /^[1-9]\d{0,17}$/.test(value) },
  scan: { form: '20261223-095845-XAUUSD', reads: (value: string) => ScanIdSchema.safeParse(value).success },
  read_written_broker: STAMP,
  read_tick_broker: STAMP,
  m1_closed_broker: STAMP,
  m5_closed_broker: STAMP,
  chat_clock: { form: '2026-12-23T11:29:10+03:30', reads: (value: string) => ChatClockSchema.safeParse(value).success },
} as const satisfies Record<string, KeyRule>

export type BlockKey = keyof typeof V2
const TABLES: Readonly<Record<BlockVersion, Partial<Record<BlockKey, KeyRule>>>> = { 1: V1, 2: V2 }
const REQUIRED = ['symbol', 'side', 'entry', 'stop'] as const satisfies readonly BlockKey[]

export interface BlockValue { readonly line: number; readonly value: string }
export interface PlanBlock {
  readonly version: BlockVersion
  /** The SHA-256 of the block alone — header to END, one space after each colon, no blank line: the same block copied twice is the same. */
  readonly sha256: string
  /** The header's line, for what the block as a whole lacks. */
  readonly line: number
  readonly values: Readonly<Partial<Record<Exclude<BlockKey, 'note'>, BlockValue>>>
  readonly notes: readonly string[]
}

export type BlockRead =
  | { readonly read: 'NONE' }
  | { readonly read: 'REFUSED'; readonly refusal: BlockRefusal }
  | { readonly read: 'WHOLE'; readonly block: PlanBlock }

const MARKER = 'HAMRAH-PLAN'
const HEADER = new RegExp(`^${MARKER}(?:[ \\t]+(\\S+))?$`)
const refused = (line: number | null, why: RefusedWhy): BlockRead => ({ read: 'REFUSED', refusal: { line, why } })

/** Whether the text holds a block at all — asked before its length, so a long text about something else is just not a block. */
const HAS_HEADER = new RegExp(`(?:^\\uFEFF?|[\\r\\n])[ \\t]*${MARKER}(?:[ \\t]+\\S+)?[ \\t]*(?:$|[\\r\\n])`)
const hasHeader = (text: string): boolean => HAS_HEADER.test(text)

export function readPlanBlock(text: string): BlockRead {
  if (!hasHeader(text)) return { read: 'NONE' }
  if (!withinBound(text)) return refused(null, { why: 'TOO_LONG' })
  const lines = linesOf(text)
  const headers = lines.flatMap((line, index) => (HEADER.test(line) ? [index] : []))
  const [from] = headers
  if (from === undefined) return { read: 'NONE' }
  if (headers[1] !== undefined) return refused(headers[1] + 1, { why: 'SECOND_BLOCK' })

  const said = HEADER.exec(lines[from] ?? '')?.[1]
  const version = BLOCK_VERSIONS.find((known) => String(known) === said)
  if (version === undefined) return refused(from + 1, { why: 'VERSION', version: pieceOf(said ?? '—') })
  const ends = lines.flatMap((line, index) => (index > from && line === 'END' ? [index] : []))
  const [to] = ends
  if (to === undefined) return refused(from + 1, { why: 'NO_END' })
  if (ends[1] !== undefined) return refused(ends[1] + 1, { why: 'SECOND_END' })
  return readLines(lines, { from, to, version })
}

function readLines(lines: readonly string[], { from, to, version }: { from: number; to: number; version: BlockVersion }): BlockRead {
  const values: Partial<Record<Exclude<BlockKey, 'note'>, BlockValue>> = {}
  const notes: string[] = []
  const canonical = [`${MARKER} ${String(version)}`]
  for (let index = from + 1; index < to; index += 1) {
    const text = lines[index] ?? ''
    if (text === '') continue
    const read = readPair(text, version)
    if ('why' in read) return refused(index + 1, read)
    if (read.key === 'note') notes.push(read.value)
    else if (values[read.key] !== undefined) return refused(index + 1, { why: 'REPEATED', key: read.key })
    else values[read.key] = { line: index + 1, value: read.value }
    canonical.push(`${read.key}: ${read.value}`)
  }
  const missing = REQUIRED.find((key) => values[key] === undefined)
  if (missing !== undefined) return refused(from + 1, { why: 'MISSING', key: missing })
  const apart = keysApart(values)
  if (apart !== null) return { read: 'REFUSED', refusal: apart }
  const sha256 = BlockShaSchema.parse(sha256Hex([...canonical, 'END'].join('\n')))
  return { read: 'WHOLE', block: { version, sha256, line: from + 1, values, notes } }
}

function readPair(text: string, version: BlockVersion): RefusedWhy | { readonly key: BlockKey; readonly value: string } {
  const pair = /^([a-z_0-9]+)[ \t]*:[ \t]*(.*)$/u.exec(text)
  if (pair === null) return { why: 'NOT_A_PAIR', text: pieceOf(text) }
  const [, name = '', value = ''] = pair
  // `hasOwn`: a key named `constructor` is as unknown as any other.
  const key = (Object.hasOwn(TABLES[version], name) ? name : undefined) as BlockKey | undefined
  const rule = key === undefined ? undefined : TABLES[version][key]
  if (key === undefined || rule === undefined) return { why: 'UNKNOWN_KEY', key: pieceOf(name), version }
  if (value === '') return { why: 'EMPTY', key }
  if (rule.words === true ? hasForbidden(value) : !isPlainAscii(value)) return { why: 'CHARACTERS', key, text: pieceOf(value) }
  return rule.reads(value) ? { key, value } : { why: 'FORM', key, text: pieceOf(value), form: rule.form }
}

/** The keys that go together, and the ones that do not: the first that breaks a rule, at its own line. */
function keysApart(values: PlanBlock['values']): BlockRefusal | null {
  const needs: readonly (readonly [keyof PlanBlock['values'], keyof PlanBlock['values']])[] = [
    ['target_2', 'target'], ['lots_1', 'lots_2'], ['lots_2', 'lots_1'], ['lots_1', 'target_2'], ['play_version', 'play'],
    ['structural_cancel_reason', 'structural_cancel'], ['invalidation_kind', 'invalidation_level'], ['invalidation_level', 'invalidation_kind'],
  ]
  for (const [key, needed] of needs) {
    const given = values[key]
    if (given !== undefined && values[needed] === undefined) return { line: given.line, why: { why: 'WITHOUT', key, needed } }
  }
  if (values.lots !== undefined && values.target_2 !== undefined) return { line: values.lots.line, why: { why: 'LOTS_WITH_TWO' } }
  return null
}
