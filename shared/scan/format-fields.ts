import { CONNECTION_STATES, ENDED_REASONS, NOT_CONNECTED_REASONS, SCAN_ACCOUNT_TYPES, SCAN_STATUSES, UNREAD_REASONS } from './schema.ts'

/**
 * **Every field of the state file, said once for any reader** (SCAN-1, D-1193; the plan's §4.2, §4.5) — its path and what it
 * holds, with its unit and its clock. `FORMAT.md` is rendered from this list (`format-doc.ts`), and `format-doc.test.ts` holds
 * the list's paths equal to the schema's, both ways: a field cannot be added to either alone.
 *
 * Units, said once in the document: a price is a decimal string at the symbol's digits; money a decimal string with two
 * decimals in `account.currency`; an instant ISO-8601 with this computer's offset; a broker time the broker's wall clock
 * `YYYY-MM-DD HH:MM:SS` with no zone.
 */
export type DocField = readonly [path: string, says: string]

/**
 * Every list of words a field can hold is the schema's own, so the document cannot drift from it — and a status is named
 * once, where the schema declares it (`LIVE` also spells a card kind: `no-kind-literals.test.ts`'s HOMONYMS).
 */
const oneOf = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1) ?? ''}`)
const [LIVE, NOT_CONNECTED, ENDED] = SCAN_STATUSES

const under = (prefix: string, fields: readonly DocField[]): DocField[] => fields.map(([path, says]) => [`${prefix}.${path}`, says])

const PLAY: readonly DocField[] = [['play', 'the play it is under, or null'], ['play.name', 'the play’s name, as the journal’s plays list holds it'], ['play.version', 'the play’s version label, or null for the journal’s built-in play, which has none']]
const ORDER: readonly DocField[] = [
  ['status', 'the order’s state in the journal’s ledger'], ['order_ticket', 'ORDER:<n>, or null'], ['expires_broker', 'a broker time, or null'], ['cancel_price', 'a price, or null'],
  ['may_be_live', 'true when the order is, or may be, in MetaTrader'],
]
const CEILING: readonly DocField[] = [['limit', 'money: the limit'], ['used', 'money: used of it now'], ['room', 'money: left under it if every open position stops out; null while the open risk is unknown']]

export const STATE_FIELDS: readonly DocField[] = [
  ['format', '"hamrah-market-snapshot": what this file is'],
  ['schema', 'an integer, 2: rises by one on any change of this file’s or bars.csv’s shape'],
  ['mode', '"WORK": the journal’s own; the simulator never writes'],
  ['status', oneOf(SCAN_STATUSES)],
  ['status_reason', `null when ${LIVE}; ${oneOf(NOT_CONNECTED_REASONS)} when ${NOT_CONNECTED}; ${oneOf(ENDED_REASONS)} when ${ENDED}`],
  ['written_at', 'an instant: when this file was written'],
  ['written_at_broker', 'a broker time: the same moment on the broker’s clock; null in an ENDED file when no clock is left'],
  ['clock', 'the two offsets this file was written with — one pair for every moment in it'],
  ['clock.broker_offset_minutes', 'an integer: minutes the broker’s clock is ahead of UTC'],
  ['clock.local_offset_minutes', 'an integer: minutes this computer’s clock is ahead of UTC'],
  ['clock.broker_day', 'YYYY-MM-DD: the broker’s day'],
  ['clock.market_closed_day', 'true on a Saturday or Sunday of the broker'],
  ['clock.day_starts_at', 'an instant: when the broker day began'],
  ['clock.day_ends_at', 'an instant: when the broker day ends'],
  ['connection', 'the journal’s live guard'],
  ['connection.state', oneOf(CONNECTION_STATES)],
  ['connection.last_read_at', 'an instant: its last good reading of MetaTrader; null before one'],
  ['account', `the account as MetaTrader last reported it; null unless ${LIVE} ({ login } alone when ${ENDED})`],
  ['account.login', 'an integer: the MetaTrader login'],
  ['account.currency', 'the account’s currency, three letters'],
  ['account.type', oneOf(SCAN_ACCOUNT_TYPES)],
  ['account.balance', 'money'],
  ['account.equity', 'money: the balance with every open position’s floating profit and swap'],
  ['account.read_at', 'an instant: when MetaTrader said it'],
  ['symbol', 'the file’s symbol ({ name } alone when ENDED)'],
  ['symbol.name', 'its name in the journal'],
  ['symbol.digits', 'an integer: the decimals of its prices'],
  ['symbol.price_scale', 'an integer: 10 to the power of digits'],
  ['quote', 'the last quote read; null when not read'],
  ['quote.bid', 'a price'], ['quote.ask', 'a price'], ['quote.spread_points', 'an integer: ask less bid, in points — below zero on a crossed quote'],
  ['quote.tick_at_broker', 'a broker time: the quote’s last tick'], ['quote.read_at', 'an instant: when it was read'],
  ['forming_bar', 'the M1 bar of the minute now forming — never in bars.csv; null when not read'],
  ['forming_bar.time_broker', 'a broker time: its opening minute'],
  ['forming_bar.open', 'a price'], ['forming_bar.high', 'a price'], ['forming_bar.low', 'a price'], ['forming_bar.close', 'a price: so far'],
  ['bars', 'bars.csv beside this file'],
  ['bars.file', 'its name'],
  ['bars.rows', 'an integer: the closed bars it holds on disk now'],
  ['bars.from_broker', 'a broker time: its first bar; null when it holds none'],
  ['bars.last_closed_broker', 'a broker time: its last closed bar; null when it holds none'],
  ['bars.state', 'WHOLE (read twice and the same), SETTLING (read once since a gap) or UNREAD'],
  ['bars.unread_reason', `null unless UNREAD: ${oneOf(UNREAD_REASONS)}`],
  ['bars.write_refused', 'true when the last rewrite of bars.csv was refused — rows and the range still name what is on disk'],
  ['bars.read_at', 'an instant: when they were last read; null before a read'],
  ['day', 'the journal’s day rules, as moments only'],
  ['day.stopped', 'null, or the day was stopped'], ['day.stopped.at', 'an instant'],
  ['day.paused', 'null, or a pause is in force'], ['day.paused.since', 'an instant'], ['day.paused.until', 'an instant: its planned end'],
  ['day.paused.span', 'UNTIL_RESUMED or TIMED'],
  ['day.mood_gate', 'null, or the mood gate holds'], ['day.mood_gate.at', 'an instant'],
  ['day.live_orders', 'an integer: orders waiting in MetaTrader that the day gate will remove'],
  ['risk', `the live guard’s figures as it last measured them; null unless ${LIVE}`],
  ['risk.read_at', 'an instant: when it measured them'],
  ['risk.budget', 'money: the day’s risk budget; null when none is set'],
  ['risk.used', 'money: used of it; null when not known'],
  ['risk.open_risk', 'money: what the open positions risk to their stops; null when not known'],
  ['risk.left', 'money: budget less used, signed — negative when over; null when either is unknown'],
  ['risk.halved', 'true when the budget is half its setting today'],
  ['risk.lock', 'the profit lock; null when none is set'],
  ['risk.lock.state', 'waiting or active'], ['risk.lock.trigger', 'money: the day’s profit that turns it on'], ['risk.lock.level', 'money: the profit it keeps'],
  ['risk.day_pnl', 'money: the day’s profit or loss'],
  ['risk.balance_at_day_start', 'money'],
  ['risk.trades', 'null, or the day’s trades against the most allowed'], ['risk.trades.n', 'an integer'], ['risk.trades.max', 'an integer'],
  ['risk.prop', 'a prop firm’s drawdown limits; null when not measured'],
  ['risk.prop.daily', 'the daily limit; null when off'], ...under('risk.prop.daily', CEILING),
  ['risk.prop.total', 'the total limit; null when off'], ...under('risk.prop.total', CEILING),
  ['risk.unavailable', 'the guard’s rules (R1…) a fact was missing for'],
  ['risk.size_ceiling', 'the most a new plan on this file’s symbol may risk: the least of the limits below, each a share of `risk.balance_at_day_start`; null when the guard gave none'],
  ...under('risk.size_ceiling', [
    ['state', 'SIZED, NO_PLAN (no new plan on this symbol now) or UNKNOWN (it cannot be told: never read it as open)'],
    ['money', 'money: the ceiling, negative when the day is past a limit; null when not known'],
    ['pct', 'the same as a percent of `risk.balance_at_day_start`, two decimals, rounded down, signed; null when not known'],
    ['limit', 'the limit that makes it so, or null: FRAME (the symbol’s risk per trade), SYMBOL_DAY (left of the symbol’s day limit), ACCOUNT_DAY (left of the account’s day limit), OPEN_RISK (left of the open-risk limit, waiting orders counted)'],
    ['no_plan', 'why there is no new plan, or null: BELOW_MIN (under the least per plan), DAY_STOP (the day’s losing trades reached the account’s number), WEEK_KILL (the symbol’s week reached its loss limit in R)'],
    ['unknown', 'why it cannot be told, or null: NO_READ (today’s trades not read), NO_FRAME (the symbol has no risk per trade of its own), CLOSE_WITHOUT_CARD (a close of today is on no card yet), OPEN_RISK_UNKNOWN (a position with no stop, or one that cannot be priced)'],
    ['week_r', 'an R multiple: the symbol’s closed trades since Monday 00:00, broker; null when none has an R, or not known'],
    ['day_losses', 'an integer: the account’s losing trades today, those of one symbol and side closed within the account’s number of seconds as one; null when not wholly known'],
  ]),
  ['plans', 'each open #plan of the account, and one sent as two orders for as long as either is live'],
  ...under('plans[]', [
    ['ref', 'its code'], ['symbol', 'its symbol'], ['side', 'LONG or SHORT'], ['entry_type', 'its entry type, or null'], ['order_type', 'MARKET, STOP or LIMIT, or null'],
    ['entry', 'a price, or null'], ['stop', 'a price, or null'], ['target', 'a price, or null; of a plan with two targets, the first half’s'], ['lots', 'lots with two decimals, or null; of a plan with two targets, both halves together'],
    ['risk_pct', 'a percent with two decimals, or null'], ['expiry_broker', 'a broker time, or null'], ['structural_cancel', 'a price, or null'],
    ['invalidation', 'null, or the rule that ends it'], ['invalidation.kind', 'M5_CLOSE_BEYOND or TRADES_BEYOND'], ['invalidation.level', 'a price'],
    ...PLAY,
    ['origin', 'where it came from'], ['origin.plan_source', 'PENDING_ORDER, OPEN_POSITION, or null'], ['origin.from_signal_broker', 'a broker time: the shadow signal it was made from, or null'],
    ['written_at', 'an instant'],
    ['executor', 'null, or the order sent from it; of a plan with two targets, one of its two orders: read halves'], ...under('executor', ORDER),
    ['target2', 'a price: the second half’s target; null for a plan with one target'],
    ['halves', 'null for a plan of one target sent as one order; else its two halves, each its own order in MetaTrader'],
    ['halves[].half', '1 or 2'], ['halves[].target', 'a price, or null'], ['halves[].lots', 'lots with two decimals, or null'],
    ['halves[].executor', 'null, or the order sent for this half'], ...under('halves[].executor', ORDER),
  ]),
  ['positions', `each open position MetaTrader reported; null unless ${LIVE}`],
  ...under('positions[]', [
    ['ticket', 'POSITION:<n>'], ['symbol', 'its symbol as MetaTrader names it'], ['side', 'LONG or SHORT'], ['lots', 'lots with two decimals'], ['entry', 'a price'],
    ['stop', 'a price, or null'], ['target', 'a price, or null'], ['opened_broker', 'a broker time'], ['profit', 'money: floating'], ['swap', 'money'],
    ['trade_ref', 'its #trade’s code, or null'], ['plan_ref', 'its #plan’s code, or null'],
  ]),
  ['trades_today', 'each #trade of the broker day'],
  ...under('trades_today[]', [
    ['ref', 'its code'], ['plan_ref', 'its #plan’s code, or null'], ['symbol', 'its symbol, or null'], ['side', 'LONG or SHORT, or null'], ['lots', 'lots with two decimals, or null'],
    ['entry', 'a price, or null'], ['stop', 'a price, or null'], ['target', 'a price, or null'], ['avg_exit', 'a price, or null'],
    ['opened_at', 'an instant'], ['closed_at', 'an instant, or null while open'], ['state', 'OPEN or CLOSED'], ['net', 'money, or null while open'],
    ['r', 'an R multiple with two decimals, or null'], ['mfe_r', 'the same, the most in its favour'], ['mae_r', 'the same, the most against it'],
    ...PLAY,
    ['setup_named_after_close', 'true when its play was named after it closed; null with no play'],
    ['pyramid', 'its pyramid’s id, `DEAL:<n>` — the ticket of its first leg’s opening deal — or null'], ['leg', 'an integer: its leg in the pyramid, or null'],
  ]),
  ['levels', 'levels another part of the journal computed for the day; null when none'],
  ['levels.computed_at_broker', 'a broker time'],
  ['levels.items', 'each level'], ...under('levels.items[]', [['source', '"prep"'], ['kind', 'the source’s own name for it'], ['price', 'a price']]),
  ['signals', 'signals another part of the journal computed for the day — never an instruction'],
  ...under('signals[]', [
    ['source', '"shadow"'], ['time_broker', 'a broker time'], ['side', 'LONG or SHORT'], ['entry', 'a price'], ['stop', 'a price'], ['target', 'a price'],
    ['status', 'SHADOW, ALERTED, MISSED or TAKEN'], ['plan_ref', 'the #plan made from it, or null'],
  ]),
  ['day_calls', 'the day’s direction calls on the file’s symbol'],
  ['day_calls.proposal', 'the journal’s proposal, or null when it has none on this symbol'], ['day_calls.proposal.label', 'UP, DOWN, RANGE or UNKNOWN'], ['day_calls.proposal.computed_at', 'an instant'],
  ['day_calls.calls', 'each call made, in order'], ...under('day_calls.calls[]', [['context', 'UP, DOWN or RANGE'], ['set_at', 'an instant'], ['source', 'OWNER, PROPOSAL or RECHECK']]),
  ['news', 'the broker day’s news events of the account’s currencies'],
  ['news.calendar', 'none, stale or fresh: the calendar MetaTrader’s recorder writes'], ['news.calendar_written_at', 'an instant, or null'],
  ['news.events', 'each event'],
  ...under('news.events[]', [
    ['at_broker', 'a broker time'], ['at', 'an instant'], ['currency', 'three letters'], ['name', 'its name as the calendar gives it, which may be empty'], ['importance', 'HIGH or MEDIUM'],
    ['window_from_broker', 'a broker time: the window around it begins'], ['window_to_broker', 'a broker time: it ends'],
  ]),
]
