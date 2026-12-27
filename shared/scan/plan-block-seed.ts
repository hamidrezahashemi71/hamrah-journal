import { brokerDayOfUnix, brokerDayStart } from '../broker-day.ts'
import { definitionFor } from '../instrument-definition.ts'
import type { BlockLots } from '../plan-outside/lots-rule.ts'
import { decimalProblem, formatScaled, parseDecimalToScaled } from '../price.ts'
import type { CardOutsideInput } from '../schemas/card-outside.ts'
import type { InvalidationKind } from '../schemas/plan-rules.ts'
import type { Direction } from '../schemas/primitives.ts'
import { MAIN_PLAY_NAME, NO_SETUP_ID } from '../schemas/setup.ts'
import type { BlockValue, PlanBlock } from './plan-block.ts'
import { pieceOf } from './outside-text.ts'
import type { BlockRefusal, RefusedWhy } from './plan-block-refusal.ts'

/**
 * **A block that was read, judged against the journal's facts** (SCAN-2, D-1264) — the values a plan form opens with, or the one
 * line that refuses it. Pure: the caller hands the account's symbols, his plays, the broker's now and the login.
 *
 * **Grammar and facts only.** The stop's side, the second target's order, the R:R and every gate of the send are the form's and
 * the dialog's, exactly as for a plan he typed. The lots are carried as the block's figures, never applied here: what they do to
 * the size is `lotsRule`'s, beside the ceiling.
 */
export interface BlockFacts {
  readonly instruments: readonly { readonly symbol: string; readonly price_scale: number; readonly lot_step: number }[]
  readonly setups: readonly { readonly id: string; readonly name: string | null; readonly version: string | null; readonly retired_at: string | null }[]
  /** The broker's clock at the journal's first read of the text; null when it is not known. */
  readonly brokerNow: number | null
  /** The login of the account the page shows; null when the account has none yet. */
  readonly login: string | null
  /** That same first read, as an instant in UTC. */
  readonly seenAt: string
}

export interface PlanBlockSeed {
  readonly symbol: string
  readonly direction: Direction
  readonly entry_price_scaled: number
  readonly stop_price_scaled: number
  readonly target_price_scaled: number | null
  readonly target2_price_scaled: number | null
  readonly setup_id: string
  readonly structural_cancel_price_scaled: number | null
  readonly structural_cancel_reason: string | null
  readonly plan_expiry_broker_minute: number | null
  readonly invalidation_kind: InvalidationKind | null
  readonly invalidation_level_scaled: number | null
  readonly body: string
}

export type SeedRead =
  | {
    readonly ok: true
    readonly seed: PlanBlockSeed
    readonly outside: CardOutsideInput & { readonly source: 'PLAN_BLOCK' }
    /** The block's own lots, as written; null when it names none. */
    readonly lots: BlockLots | null
    /** The broker's day its expiry is on: a save after that day's midnight would move it, and is refused. */
    readonly expiryDay: string | null
  }
  | { readonly ok: false; readonly refusal: BlockRefusal }

/** One refusal ends the reading, from wherever it is found; it never leaves this file. */
class Refused extends Error {
  readonly line: number
  readonly why: RefusedWhy
  // In the body, not as parameter properties: Node runs this file with its types stripped only (`server/http/listen.ts`).
  constructor(line: number, why: RefusedWhy) {
    super(why.why)
    this.line = line
    this.why = why
  }
}

export function seedOfBlock(block: PlanBlock, facts: BlockFacts): SeedRead {
  try {
    return { ok: true, ...judge(block, facts) }
  } catch (problem) {
    if (problem instanceof Refused) return { ok: false, refusal: { line: problem.line, why: problem.why } }
    throw problem
  }
}

function judge(block: PlanBlock, facts: BlockFacts): Omit<Extract<SeedRead, { ok: true }>, 'ok'> {
  const { values } = block
  const need = (key: 'symbol' | 'side' | 'entry' | 'stop'): BlockValue => {
    const given = values[key]
    if (given === undefined) throw new Refused(block.line, { why: 'MISSING', key })
    return given
  }
  if (values.login !== undefined && values.login.value !== facts.login) throw new Refused(values.login.line, { why: 'OTHER_LOGIN', login: values.login.value })
  const symbol = need('symbol')
  const instrument = definitionFor(facts.instruments, symbol.value)
  if (instrument === null) throw new Refused(symbol.line, { why: 'NO_SYMBOL', symbol: symbol.value })

  const price = (key: keyof PlanBlock['values'], given: BlockValue): number => priceOf(key, given, instrument.price_scale)
  const priced = (key: keyof PlanBlock['values']): number | null => { const given = values[key]; return given === undefined ? null : price(key, given) }
  const invalidation = values.invalidation_kind?.value
  return {
    seed: {
      symbol: symbol.value,
      direction: need('side').value === 'LONG' ? 'LONG' : 'SHORT',
      entry_price_scaled: price('entry', need('entry')),
      stop_price_scaled: price('stop', need('stop')),
      target_price_scaled: priced('target'),
      target2_price_scaled: priced('target_2'),
      setup_id: playOf(values, facts.setups),
      structural_cancel_price_scaled: priced('structural_cancel'),
      structural_cancel_reason: values.structural_cancel_reason?.value ?? null,
      plan_expiry_broker_minute: expiryOf(values.expiry_broker, facts.brokerNow),
      invalidation_kind: invalidation === 'M5_CLOSE_BEYOND' || invalidation === 'TRADES_BEYOND' ? invalidation : null,
      invalidation_level_scaled: priced('invalidation_level'),
      body: block.notes.join('\n'),
    },
    lots: lotsOf(values, instrument.lot_step),
    expiryDay: values.expiry_broker?.value.slice(0, 10) ?? null,
    outside: markerOf(block, facts),
  }
}

/** By `readDecimal`, the form's one rule: trailing zeros past the symbol's scale are no more decimals (D-1212). */
function priceOf(key: string, { line, value }: BlockValue, scale: number): number {
  const wrong = decimalProblem(value, scale)
  if (wrong?.problem === 'tooPrecise') throw new Refused(line, { why: 'DECIMALS', key, text: pieceOf(value), decimals: wrong.decimals })
  const scaled = wrong === null ? parseDecimalToScaled(value, scale, 'price') : 0
  if (scaled <= 0) throw new Refused(line, { why: 'SIZE', key, text: pieceOf(value) })
  return scaled
}

/** A play by its name among those he still trades; with more than one version, the version is asked for. None named: «Main». */
function playOf(values: PlanBlock['values'], setups: BlockFacts['setups']): string {
  const { play, play_version: version } = values
  if (play === undefined || (play.value === MAIN_PLAY_NAME && version === undefined)) return NO_SETUP_ID
  const named = setups.filter((one) => one.name === play.value && one.retired_at === null && (version === undefined || one.version === version.value))
  const [only] = named
  if (only === undefined) throw new Refused(play.line, { why: 'NO_PLAY', play: pieceOf(version === undefined ? play.value : `${play.value} ${version.value}`) })
  if (named.length > 1) throw new Refused(play.line, { why: 'PLAY_VERSIONS', play: play.value })
  return only.id
}

/** A broker stamp as the broker's seconds (`broker-day.ts`): its wall clock read as if it were UTC. */
const unixOf = (stamp: string): number => Date.parse(`${stamp.replace(' ', 'T')}Z`) / 1000

/** Ahead, and on the broker's today: a plan keeps the minute alone, read on the day it is written. */
function expiryOf(given: BlockValue | undefined, brokerNow: number | null): number | null {
  if (given === undefined) return null
  if (brokerNow === null) throw new Refused(given.line, { why: 'NO_CLOCK' })
  const at = unixOf(given.value)
  if (at <= brokerNow) throw new Refused(given.line, { why: 'PASSED', at: given.value })
  if (given.value.slice(0, 10) !== brokerDayOfUnix(brokerNow)) throw new Refused(given.line, { why: 'NOT_TODAY', at: given.value })
  return Math.floor((at - brokerDayStart(at)) / 60)
}

/** On the symbol's volume step, exactly: never rounded to it. */
function lotsOf(values: PlanBlock['values'], step: number): BlockLots | null {
  const read = (key: 'lots' | 'lots_1' | 'lots_2'): number | null => {
    const given = values[key]
    if (given === undefined) return null
    const hundredths = decimalProblem(given.value, 100) === null ? parseDecimalToScaled(given.value, 100, 'volume') : 0
    if (hundredths <= 0) throw new Refused(given.line, { why: 'SIZE', key, text: pieceOf(given.value) })
    if (hundredths % step !== 0) throw new Refused(given.line, { why: 'OFF_STEP', key, text: pieceOf(given.value), step: formatScaled(step, 100) })
    return hundredths
  }
  const [one, first, second] = [read('lots'), read('lots_1'), read('lots_2')]
  if (one !== null) return { total: one, first: null }
  if (first === null || second === null) return null
  if (!Number.isSafeInteger(first + second)) throw new Refused(values.lots_2?.line ?? 0, { why: 'SIZE', key: 'lots_2', text: pieceOf(values.lots_2?.value ?? '') })
  return { total: first + second, first }
}

/**
 * What the plan keeps of its text. **The age is the journal's clock less the snapshot's own stamp** (R4), whole seconds, and null
 * when either is missing — never worked out from `chat_clock`, which is another machine's.
 */
function markerOf({ version, sha256, values }: PlanBlock, { brokerNow, seenAt }: BlockFacts): CardOutsideInput & { readonly source: 'PLAN_BLOCK' } {
  const read = values.read_written_broker?.value ?? null
  return {
    source: 'PLAN_BLOCK',
    format_version: version,
    block_sha256: sha256,
    scan_id: values.scan?.value ?? null,
    read_written_broker: read,
    read_tick_broker: values.read_tick_broker?.value ?? null,
    m1_closed_broker: values.m1_closed_broker?.value ?? null,
    m5_closed_broker: values.m5_closed_broker?.value ?? null,
    chat_clock: values.chat_clock?.value ?? null,
    age_seconds: ageAt(read, brokerNow),
    seen_at: seenAt,
  }
}

const ageAt = (read: string | null, brokerNow: number | null): number | null => (read === null || brokerNow === null ? null : brokerNow - unixOf(read))

/** The marker's own age rule, for a file's row, which is written before any plan is made of it (`server/scan/inbox.ts`). */
export const ageOfBlock = (block: PlanBlock, brokerNow: number): number | null => ageAt(block.values.read_written_broker?.value ?? null, brokerNow)

/** The block's expiry on the broker's clock; null when it names none. */
export const expiryUnixOf = ({ values }: PlanBlock): number | null => (values.expiry_broker === undefined ? null : unixOf(values.expiry_broker.value))
