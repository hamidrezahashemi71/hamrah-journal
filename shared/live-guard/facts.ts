import type { ContextCall } from '../day-context/alignment.ts'
import type { AlertLevel, Measured } from '../schemas/alert-event.ts'
import type { OrderPairs } from '../pyramids.ts'
import type { BalanceDeal, Deal } from '../schemas/deal.ts'
import type { MoodRow } from '../day-mood/gate.ts'
import type { GuardSettings } from '../schemas/guard-settings.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { Widening } from './stop-widenings.ts'
import type { GuardInstrument } from './symbol-frame.ts'

/**
 * **What the live guard judges from** (5L-A, HAMRAH_LIVE_ASSISTANT_SPEC §3 L-A). Plain data, gathered by the server's
 * tick and handed to `evaluate` — the rules read nothing else, so every one of them is a pure function of this.
 *
 * **Every time here is on the broker's clock**, encoded the way MetaTrader encodes it (seconds since the epoch as if
 * that wall clock were UTC), so an interval between two of them needs no offset. **Every figure is MetaTrader's own**:
 * no card is read, so a trade not yet synced is still guarded (D-388).
 */
export interface GuardFacts {
  /** Now, on the broker's clock. */
  readonly brokerNowUnix: number
  /** The broker's midnight that began this broker day (`shared/broker-day.ts`). */
  readonly dayStartUnix: number
  /** The broker's offset from UTC and his own, in minutes — R7 alone needs them, to read a deal's time on his clock. */
  readonly brokerOffsetMinutes: number
  readonly localOffsetMinutes: number
  readonly account: { readonly balance_minor: number; readonly equity_minor: number }
  /**
   * The balance the journal's account says it started from (`accounts.initial_balance_minor`) — R31's static base, the
   * firm's "initial balance" (PROP-2, D-675). His own setting on the account, not a figure off a card (D-388).
   */
  readonly initialBalanceMinor: number
  readonly positions: readonly LivePosition[]
  /**
   * This broker day's executed deals and deposits, oldest first — null when they could not be read. `closingsBefore`
   * are the closing deals of the 24 hours before the day start: R5's window reaches back across the broker's midnight,
   * and nothing else reads them — the day's own figures never do. `openingsBefore` are the opening deals, older than
   * the day start, of the positions still open: the commission each paid is what closing it will cost (`budget.ts`),
   * and they too are in no figure of today's.
   */
  readonly today: {
    readonly deals: readonly Deal[]
    readonly balanceDeals: readonly BalanceDeal[]
    readonly closingsBefore: readonly Deal[]
    readonly openingsBefore: readonly Deal[]
    /**
     * Every deal older than the day start on a symbol that has a position open now — openings and closings alike. Read
     * by the pyramids alone (`pyramid-view.ts`): a leg held across the broker's midnight is numbered by its whole
     * pyramid, legs that closed yesterday included, exactly as the day sync numbers it. In no figure of today's.
     */
    readonly dealsBefore: readonly Deal[]
    /**
     * Whether the read holds any deal or balance row older than the day start (TERM-1 item 00, D-829). False on an
     * account first funded today: it had no money at the broker's midnight, so its day is judged from its opening balance.
     */
    readonly anythingBefore: boolean
    /** The halves of his two-target sends, as order numbers (D-1241) — read by the pyramids alone. Left out: there are none. */
    readonly pairs?: OrderPairs
  } | null
  /** The closed P/L before this broker day: its total and the highest it ever stood — null when not read. */
  readonly history: ClosedHistory | null
  /**
   * The journal's instruments by symbol, each with his risk frame (0094, `symbol-frame.ts`). A symbol not here has no risk
   * the guard may compute (D-252).
   */
  readonly instruments: ReadonlyMap<string, GuardInstrument>
  /** The account's own two limits: R1's and R4's. Null is off. */
  readonly limits: { readonly daily_loss_max_bp: number | null; readonly risk_pct_max_bp: number | null }
  readonly settings: GuardSettings
  /**
   * The stops the recorder saw moved away from price today (R16). `none` — no recorder writes for this login, so the
   * rule is not available on this account, never inferred from two polls (Addendum B §12). `unread` — not read now.
   */
  readonly stops: { readonly state: 'none' } | { readonly state: 'unread' } | { readonly state: 'read'; readonly widenings: readonly Widening[] }
  /**
   * The legs the guard already recorded (`pyramid_legs`): this broker day's, and those of the positions still open.
   * Its memory of what each leg was allowed when it was first sized — the alerts' memory is `fired`, this is the
   * pyramids' (5L-B2).
   */
  readonly legs: readonly SizedLeg[]
  /**
   * **What the `#trade` of a position still lacks of his own** (5L-B, R17; session 6) — for the positions with a closing
   * deal today, by position number. A position the journal has no live `#trade` for is absent. The one thing the guard
   * reads off a card, and none of it is a figure: nothing a card holds is ever read into the guard's own (D-388).
   */
  readonly trades: ReadonlyMap<number, TradeNotes & { readonly opened_broker_time_unix: number }>
  /**
   * **The either/or groups of the account, as position numbers** (PLAN-1, R20): per group, per plan, the positions that
   * plan leads to — by ticket alone. The second and last thing the guard reads off a card, and like the first none of
   * it is a figure (D-388).
   */
  readonly scenarios: readonly ScenarioPositions[]
  /**
   * **This broker day's context calls, in the order he made them** (CTX-1, `day_contexts`) — what R25 and R26 judge a
   * fill against: the call in force **on the fill's symbol** at its fill time, never the day's last. Empty: none made yet.
   */
  readonly contexts: readonly ContextCall[]
  /**
   * **This broker day's moods, in the order he set them** (FIELD-1F, `day_moods`) — what R29 judges by his
   * `end_moods` (GREEN-2, Q1). Empty: he has set none yet.
   */
  readonly moods: readonly MoodRow[]
}

/** One either/or group: for each of its plans that leads to any position, those positions' numbers. */
export interface ScenarioPositions {
  readonly group_id: string
  readonly plans: readonly (readonly number[])[]
}

/** Whether a `#trade` holds a reason, names a setup (its own or its first leg's), and answers the plan question. */
export interface TradeNotes {
  readonly has_reason: boolean
  readonly has_setup: boolean
  readonly has_adherence: boolean
  /**
   * GREEN-3 C (D-687): no live `#result` closing it says only OTHER with an empty note — his reason (`exit_why`) or
   * else MetaTrader's (`exitWhyOf`). True while no result settles it yet: nothing is missing from what is not there.
   */
  readonly has_exit: boolean
}

/** A leg as the guard recorded it (`pyramid_legs`), or is about to (`pyramid-view.ts`). */
export interface SizedLeg {
  readonly position_id: number
  /** The `DEAL:` ticket of the pyramid's first leg's opening deal. */
  readonly pyramid_id: string
  readonly leg_index: number
  /** R as it stood before this leg. */
  readonly room_before_minor: number
  /** Null when an earlier leg of the pyramid was never recorded: the chain is not guessed across. */
  readonly allowed_risk_minor: number | null
  /** Entry → stop × volume as first seen, without the cost of closing. */
  readonly risk_minor: number
}

export interface ClosedHistory {
  readonly pnl_minor: number
  /** Never below zero: the balance he started from is the first high. */
  readonly peak_pnl_minor: number
}

/**
 * R1–R17 and R20 are judged by the engine (`evaluate.ts`). R18, the ended day's line, and R19, a deal that could not
 * be recorded, are written by the tick's recording (`server/live/recording.ts`): neither is a judgement of the day's
 * facts. R20 (PLAN-1) took the next free number; it is not the recording's. R21 (5L-C), a chart picture the recorder
 * could not take, is written by the tick's look over the pictures (`server/live/shots.ts`), and is not judged either.
 * R22 and R23 (5L-D), a high-impact release ahead and its window, are written by the tick's look over the recorder's
 * calendar (`server/live/news.ts`); R24, a price he set an alert on, by its look over the quotes (`server/live/prices.ts`).
 * R25 and R26 (CTX-1), a fill against the day's context and a fill with none, are the engine's again; so are R27 and
 * R28 (PROP-1), the prop firm's open-risk and floating-loss limits, R29 (GREEN-2), a mood that ends the day (Q1), and
 * R30 and R31 (PROP-2), the prop firm's daily and total drawdown. R33 (RISK-FRAME-1, D-1207), a symbol's realized loss
 * reaching the day cap he typed for it, is the engine's too; "R32" names SURVIVE-1's survival cap, which is not an alert.
 */
export const RULE_IDS = [
  'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R13a', 'R13b', 'R14', 'R15', 'R16', 'R17', 'R18', 'R19', 'R20', 'R21', 'R22', 'R23', 'R24', 'R25', 'R26', 'R27', 'R28', 'R29',
  'R30', 'R31', 'R33',
] as const

/** The ids the engine does not judge: written by the tick's recording, never by `GUARD_RULES`. */
export const RECORDING_RULE_IDS: readonly string[] = ['R18', 'R19', 'R21', 'R22', 'R23', 'R24']
export type RuleId = (typeof RULE_IDS)[number]

/** An alert to fire: the rule, what it is about, which firing, and the figures it was measured from. */
export interface Alert {
  readonly rule: RuleId
  readonly level: AlertLevel
  /** A position's ticket, a group of them, or '' for the account as a whole. */
  readonly subject: string
  readonly step: number
  readonly measured: Measured
}

/** An alert already stored for this broker day — the guard's memory (`alert_events`). */
export interface Fired {
  readonly rule: string
  readonly subject: string
  readonly step: number
  readonly broker_time_unix: number
  /** What it measured when it fired. R13b reads the lock's own and R2 the limit's — each for `deals_until_unix`. */
  readonly measured?: Measured
}

export const hasFired = (fired: readonly Fired[], rule: RuleId, subject: string, step: number): boolean =>
  fired.some((one) => one.rule === rule && one.subject === subject && one.step === step)

/** What a position is called in an alert's subject. */
export const positionSubject = (positionId: number): string => `POSITION:${String(positionId)}`

/** `POSITION:386788801` → `386788801`. */
export const numberOfTicket = (ticket: string): string => ticket.slice(ticket.indexOf(':') + 1)

/** What a group of positions is called: their numbers alone, in order, so twenty legs still fit the subject. */
export const groupSubject = (tickets: readonly string[]): string => tickets.map(numberOfTicket).sort().join('+').slice(0, 200)
