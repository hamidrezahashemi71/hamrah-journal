import { z } from 'zod'

import { CardRefSchema } from '../card-ref/ref.ts'
import type { Ceiling as Ceiled } from '../live-guard/ceiling.ts'
import { RULE_IDS } from '../live-guard/facts.ts'
import { IMPORTANCES } from '../news/calendar.ts'
import { DayContextSourceSchema, DayContextValueSchema } from '../schemas/day-context.ts'
import { PauseSpanSchema } from '../schemas/day-pause.ts'
import { EntryTypeSchema } from '../schemas/entry-type.ts'
import { ExecutorStatusSchema } from '../schemas/executor-order.ts'
import { OrderTypeSchema } from '../schemas/order-type.ts'
import { LivePositionSchema } from '../schemas/live.ts'
import { InvalidationKindSchema } from '../schemas/plan-rules.ts'
import { PrepLevelKindSchema } from '../schemas/prep.ts'
import { LegIndexSchema, PyramidIdSchema } from '../schemas/pyramid-facts.ts'
import { AccountTypeSchema, DirectionSchema, LocalDaySchema, PlanSourceSchema, SymbolSchema, TicketSchema } from '../schemas/primitives.ts'
import { SetupNameSchema, SetupVersionSchema } from '../schemas/setup.ts'
import { ProposalLabelSchema, SignalStatusSchema } from '../schemas/signal.ts'

/**
 * **`state_<login>_<SYMBOL>.json`, as a schema** (SCAN-1, D-1193; the plan's §4.2, §6) — an open format for any reader, and
 * the writer parses its own output against it before a byte is written. **Strict at every level and typed**: every string
 * is an enum or a pattern but four — a news event's name (the recorder's own printable rule), a play's name (his label for
 * it, as the setups table holds it), and a position's symbol (MetaTrader's name for it, 1–32 characters, as the live read
 * holds it). No card text, note, tag, picture, secret or simulator figure has a field to go in (§6's allow-list).
 *
 * **Never narrower than the journal** (the live check of 2026-12-16, D-1203): the writer refuses the whole file for one fact
 * outside a rule here, so every rule takes at least what the journal itself holds for the same fact — its own schema object
 * where one exists (a pyramid's id, a leg, a position's symbol), and for a figure the text of any integer the journal may
 * hold. `schema-walk.test.ts` walks every field against the journal's extremes.
 *
 * **A union on `status`**: LIVE carries every part; NOT_CONNECTED nulls what only MetaTrader can say now (the account, the
 * risk, the positions, the quote, the forming bar); ENDED is its header alone — so an ENDED file cannot carry a figure.
 * The keys keep one order in every status. `schema` rises by one on any change of shape (§4.4), and `FORMAT.md` with it.
 */
export const SCAN_FORMAT = 'hamrah-market-snapshot'
export const SCAN_SCHEMA_VERSION = 3

/** The folder's three names (§4.1). The writer refuses any other. */
export const STATE_FILE = /^state_[1-9]\d{0,17}_[A-Z0-9._]{1,32}\.json$/
export const BARS_FILE = /^bars_[1-9]\d{0,17}_[A-Z0-9._]{1,32}\.csv$/
export const FORMAT_FILE = 'FORMAT.md'

/**
 * A price at the symbol's digits, `3681.42` — never a float, never grouped. As long as any scaled price the journal holds (a
 * safe integer, 16 digits, at up to eight decimals); lots, a percent and an R multiple are hundredths with no ceiling in the
 * journal, so 14 digits before the point (D-1203).
 */
const Price = z.string().regex(/^\d{1,16}(?:\.\d{1,8})?$/, 'a price at the symbol’s digits')
/** Money in the account's currency, two decimals, `-32.40`. */
const Money = z.string().regex(/^-?\d{1,15}\.\d{2}$/, 'money with two decimals')
const Lots = z.string().regex(/^\d{1,14}\.\d{2}$/, 'lots with two decimals')
const Percent = z.string().regex(/^\d{1,14}\.\d{2}$/, 'a percent with two decimals')
/** A percent that may be below zero: how far past its cap a day is. */
const SignedPercent = z.string().regex(/^-?\d{1,14}\.\d{2}$/, 'a signed percent with two decimals')
const RMultiple = z.string().regex(/^-?\d{1,14}\.\d{2}$/, 'an R multiple with two decimals')
/** An instant, with his offset and no fraction, `2026-12-09T13:42:05+03:30`. */
const Instant = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/, 'an instant with its offset')
/** The broker's wall clock, `2026-12-09 12:12:05` — no zone is claimed. */
const BrokerTime = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, 'the broker’s wall clock')
const Login = z.int().min(1).max(Number.MAX_SAFE_INTEGER)
const Count = z.int().min(0)
const Currency = z.string().regex(/^[A-Z]{3}$/, 'a currency code')
/** The recorder's calendar name rule (`shared/news/calendar.ts`): printable ASCII, at most 120 — and empty, as the calendar takes it. */
const EventName = z.string().regex(/^[\x20-\x7e]{0,120}$/, 'an event name as the recorder writes it')

export const SCAN_STATUSES = ['LIVE', 'NOT_CONNECTED', 'ENDED'] as const
export const NOT_CONNECTED_REASONS = ['NO_CONNECTOR', 'NO_TERMINAL', 'OLD_CONNECTOR', 'UNREADABLE', 'NO_CLOCK'] as const
/** `DAY_OVER` (D-1224): the file's broker day ended, and its symbol is not one of the new day's. */
export const ENDED_REASONS = ['OTHER_LOGIN', 'SWITCHED_OFF', 'DAY_OVER'] as const
/** The live guard's state, as `GuardStatus.state` says it. */
export const CONNECTION_STATES = ['WATCHING', 'STARTING', 'ABSENT', 'UNREADABLE', 'UNBOUND', 'CLOCK', 'OFF'] as const
export const BARS_STATES = ['WHOLE', 'SETTLING', 'UNREAD'] as const
export const UNREAD_REASONS = ['NO_ANSWER', 'OLD_CONNECTOR', 'SCALE', 'OTHER_LOGIN'] as const

const Clock = z.strictObject({
  broker_offset_minutes: z.int(), local_offset_minutes: z.int(), broker_day: LocalDaySchema, market_closed_day: z.boolean(),
  day_starts_at: Instant, day_ends_at: Instant,
})
const Connection = z.strictObject({ state: z.enum(CONNECTION_STATES), last_read_at: Instant.nullable() })
/** Never SIM: nothing of the simulator is written (§6). */
export const SCAN_ACCOUNT_TYPES = AccountTypeSchema.exclude(['SIM']).options
const Account = z.strictObject({ login: Login, currency: Currency, type: z.enum(SCAN_ACCOUNT_TYPES), balance: Money, equity: Money, read_at: Instant })
const SymbolPart = z.strictObject({ name: SymbolSchema, digits: z.int().min(0).max(8), price_scale: z.int().min(1) })
/** `spread_points` is ask less bid, as read: MetaTrader may report a crossed quote, and the journal's own quote has no order rule. */
const Quote = z.strictObject({ bid: Price, ask: Price, spread_points: z.int(), tick_at_broker: BrokerTime, read_at: Instant })
const Bar = z.strictObject({ time_broker: BrokerTime, open: Price, high: Price, low: Price, close: Price })
const Bars = z.strictObject({
  file: z.string().regex(BARS_FILE), rows: Count, from_broker: BrokerTime.nullable(), last_closed_broker: BrokerTime.nullable(),
  state: z.enum(BARS_STATES), unread_reason: z.enum(UNREAD_REASONS).nullable(), write_refused: z.boolean(), read_at: Instant.nullable(),
}).superRefine((bars, ctx) => {
  if ((bars.state === 'UNREAD') !== (bars.unread_reason !== null)) ctx.addIssue({ code: 'custom', path: ['unread_reason'], message: 'a reason when, and only when, the bars are unread' })
  if ((bars.rows === 0) !== (bars.last_closed_broker === null) || (bars.rows === 0) !== (bars.from_broker === null)) ctx.addIssue({ code: 'custom', path: ['rows'], message: 'the range names what is on disk' })
})
const Day = z.strictObject({
  stopped: z.strictObject({ at: Instant }).nullable(),
  paused: z.strictObject({ since: Instant, until: Instant, span: PauseSpanSchema }).nullable(),
  mood_gate: z.strictObject({ at: Instant }).nullable(),
  live_orders: Count,
})
const Ceiling = z.strictObject({ limit: Money, used: Money, room: Money.nullable() })
/** Every word of one of the ceiling's own lists, itself — one added there and not here fails to compile, so no file is ever refused for it. */
type Words<T extends string | null> = { readonly [K in NonNullable<T>]: K }
/** The most a new plan on the file's own symbol may risk (SIZE-CEIL-1, D-1258; `live-guard/ceiling.ts`). Figures and enums alone. */
const SizeCeiling = z.strictObject({
  state: z.enum({ SIZED: 'SIZED', NO_PLAN: 'NO_PLAN', UNKNOWN: 'UNKNOWN' } as const satisfies Words<Ceiled['state']>),
  money: Money.nullable(), pct: SignedPercent.nullable(),
  limit: z.enum({ FRAME: 'FRAME', SYMBOL_DAY: 'SYMBOL_DAY', ACCOUNT_DAY: 'ACCOUNT_DAY', OPEN_RISK: 'OPEN_RISK' } as const satisfies Words<Ceiled['limit']>).nullable(),
  no_plan: z.enum({ BELOW_MIN: 'BELOW_MIN', DAY_STOP: 'DAY_STOP', WEEK_KILL: 'WEEK_KILL' } as const satisfies Words<Ceiled['no_plan']>).nullable(),
  unknown: z.enum({ NO_READ: 'NO_READ', NO_FRAME: 'NO_FRAME', CLOSE_WITHOUT_CARD: 'CLOSE_WITHOUT_CARD', OPEN_RISK_UNKNOWN: 'OPEN_RISK_UNKNOWN' } as const satisfies Words<Ceiled['unknown']>).nullable(),
  week_r: RMultiple.nullable(), day_losses: Count.nullable(),
})
const Risk = z.strictObject({
  read_at: Instant, budget: Money.nullable(), used: Money.nullable(), open_risk: Money.nullable(), left: Money.nullable(), halved: z.boolean(),
  lock: z.strictObject({ state: z.enum(['waiting', 'active']), trigger: Money, level: Money }).nullable(),
  day_pnl: Money.nullable(), balance_at_day_start: Money.nullable(),
  trades: z.strictObject({ n: Count, max: Count }).nullable(),
  prop: z.strictObject({ daily: Ceiling.nullable(), total: Ceiling.nullable() }).nullable(),
  unavailable: z.array(z.enum(RULE_IDS)),
  // SIZE-CEIL-1 (D-1258): added, none before it changed.
  size_ceiling: SizeCeiling.nullable(),
})
/** A play: its name and its version label — none for the journal's built-in play «Main» (HOUG-1, D-1026), which has no row. */
const Play = z.strictObject({ name: SetupNameSchema, version: SetupVersionSchema.nullable() })
const PlanOrder = z.strictObject({
  status: ExecutorStatusSchema, order_ticket: TicketSchema.nullable(), expires_broker: BrokerTime.nullable(), cancel_price: Price.nullable(), may_be_live: z.boolean(),
})
const PlanRow = z.strictObject({
  ref: CardRefSchema, symbol: SymbolSchema, side: DirectionSchema, entry_type: EntryTypeSchema.nullable(), order_type: OrderTypeSchema.nullable(),
  entry: Price.nullable(), stop: Price.nullable(), target: Price.nullable(), lots: Lots.nullable(), risk_pct: Percent.nullable(),
  expiry_broker: BrokerTime.nullable(), structural_cancel: Price.nullable(),
  invalidation: z.strictObject({ kind: InvalidationKindSchema, level: Price }).nullable(),
  play: Play.nullable(),
  origin: z.strictObject({ plan_source: PlanSourceSchema.nullable(), from_signal_broker: BrokerTime.nullable() }),
  written_at: Instant,
  executor: PlanOrder.nullable(),
  // PLAN-PARTS-2 (D-1244): added, none before them changed — `target` is the first half's, `lots` the whole plan's.
  target2: Price.nullable(),
  halves: z.array(z.strictObject({ half: z.literal([1, 2]), target: Price.nullable(), lots: Lots.nullable(), executor: PlanOrder.nullable() })).nullable(),
})
const PositionRow = z.strictObject({
  ticket: TicketSchema, symbol: LivePositionSchema.shape.symbol, side: DirectionSchema, lots: Lots, entry: Price, stop: Price.nullable(), target: Price.nullable(),
  opened_broker: BrokerTime, profit: Money, swap: Money, trade_ref: CardRefSchema.nullable(), plan_ref: CardRefSchema.nullable(),
})
const TradeRow = z.strictObject({
  ref: CardRefSchema, plan_ref: CardRefSchema.nullable(), symbol: SymbolSchema.nullable(), side: DirectionSchema.nullable(), lots: Lots.nullable(),
  entry: Price.nullable(), stop: Price.nullable(), target: Price.nullable(), avg_exit: Price.nullable(),
  opened_at: Instant, closed_at: Instant.nullable(), state: z.enum(['OPEN', 'CLOSED']),
  net: Money.nullable(), r: RMultiple.nullable(), mfe_r: RMultiple.nullable(), mae_r: RMultiple.nullable(),
  play: Play.nullable(), setup_named_after_close: z.boolean().nullable(), pyramid: PyramidIdSchema.nullable(), leg: LegIndexSchema.nullable(),
})
const Levels = z.strictObject({
  computed_at_broker: BrokerTime,
  items: z.array(z.strictObject({ source: z.literal('prep'), kind: PrepLevelKindSchema, price: Price })),
})
const SignalRow = z.strictObject({
  source: z.literal('shadow'), time_broker: BrokerTime, side: DirectionSchema, entry: Price, stop: Price, target: Price,
  status: SignalStatusSchema, plan_ref: CardRefSchema.nullable(),
})
const DayCalls = z.strictObject({
  proposal: z.strictObject({ label: ProposalLabelSchema, computed_at: Instant }).nullable(),
  calls: z.array(z.strictObject({ context: DayContextValueSchema, set_at: Instant, source: DayContextSourceSchema })),
})
const News = z.strictObject({
  calendar: z.enum(['none', 'stale', 'fresh']), calendar_written_at: Instant.nullable(),
  events: z.array(z.strictObject({
    at_broker: BrokerTime, at: Instant, currency: Currency, name: EventName, importance: z.enum(IMPORTANCES),
    window_from_broker: BrokerTime, window_to_broker: BrokerTime,
  })),
})

const HEADER = { format: z.literal(SCAN_FORMAT), schema: z.literal(SCAN_SCHEMA_VERSION), mode: z.literal('WORK') }

export const LiveStateSchema = z.strictObject({
  ...HEADER, status: z.literal('LIVE'), status_reason: z.null(), written_at: Instant, written_at_broker: BrokerTime,
  clock: Clock, connection: Connection, account: Account, symbol: SymbolPart, quote: Quote.nullable(), forming_bar: Bar.nullable(),
  bars: Bars, day: Day, risk: Risk, plans: z.array(PlanRow), positions: z.array(PositionRow),
  trades_today: z.array(TradeRow), levels: Levels.nullable(), signals: z.array(SignalRow), day_calls: DayCalls, news: News,
})
/** Not connected: the journal's own parts still written; what only MetaTrader can say now is null. */
const NotConnectedStateSchema = z.strictObject({
  ...HEADER, status: z.literal('NOT_CONNECTED'), status_reason: z.enum(NOT_CONNECTED_REASONS), written_at: Instant, written_at_broker: BrokerTime,
  clock: Clock, connection: Connection, account: z.null(), symbol: SymbolPart, quote: z.null(), forming_bar: z.null(),
  bars: Bars, day: Day, risk: z.null(), plans: z.array(PlanRow), positions: z.null(),
  trades_today: z.array(TradeRow), levels: Levels.nullable(), signals: z.array(SignalRow), day_calls: DayCalls, news: News,
})
/** Ended: the header alone — the login and the symbol's name, and when; null when no clock is left. */
const EndedStateSchema = z.strictObject({
  ...HEADER, status: z.literal('ENDED'), status_reason: z.enum(ENDED_REASONS), written_at: Instant, written_at_broker: BrokerTime.nullable(),
  clock: z.null(), connection: z.null(), account: z.strictObject({ login: Login }), symbol: z.strictObject({ name: SymbolSchema }), quote: z.null(), forming_bar: z.null(),
  bars: z.null(), day: z.null(), risk: z.null(), plans: z.null(), positions: z.null(),
  trades_today: z.null(), levels: z.null(), signals: z.null(), day_calls: z.null(), news: z.null(),
})

export const ScanStateSchema = z.discriminatedUnion('status', [LiveStateSchema, NotConnectedStateSchema, EndedStateSchema])
export type ScanState = z.infer<typeof ScanStateSchema>
export type LiveState = z.infer<typeof LiveStateSchema>
export type NotConnectedState = z.infer<typeof NotConnectedStateSchema>
export type EndedState = z.infer<typeof EndedStateSchema>

/** The top-level keys, in the order every status writes them (§4.2). */
export const STATE_KEYS: readonly string[] = Object.keys(LiveStateSchema.shape)
