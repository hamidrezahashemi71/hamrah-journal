import type { DayBudget, RiskUsed, Secured } from './budget.ts'
import type { Ceilings } from './ceiling.ts'
import type { RuleId } from './facts.ts'
import type { PropFigures } from './prop.ts'
import type { PropDrawdown } from './prop-drawdown.ts'
import type { ReaderState } from './notify/plan-pushes.ts'
import type { SizingStatus } from './sizing-status.ts'
import type { SurviveFacts } from '../survive/tomorrow.ts'
import type { Mood } from '../schemas/day-mood.ts'

/** The daily risk budget as the day view shows it (5L-B1, `budget.ts`). */
export interface BudgetStatus {
  /** B. Null when he has set no budget. */
  readonly budget_minor: number | null
  /** B is half its setting today: the broker day began in drawdown. */
  readonly halved: boolean
  /** WC — and R is `budget_minor − used_minor`, when both are numbers. */
  readonly used: RiskUsed
  /** Null when he has set no profit lock. `active` once R13 has fired today, for the rest of the broker day. */
  readonly lock: {
    readonly state: 'waiting' | 'active'
    readonly trigger_minor: number
    readonly level_minor: number
    readonly secured: Secured
  } | null
}

/** `locked` is whether R13 has fired this broker day — stored earlier, or by this very judging. */
export function budgetStatusOf(budget: DayBudget | null, locked: boolean): BudgetStatus | null {
  if (budget === null) return null
  return {
    budget_minor: budget.budget_minor,
    halved: budget.halved,
    used: budget.used,
    lock: budget.lock === null ? null : { state: locked ? 'active' : 'waiting', ...budget.lock, secured: budget.secured },
  }
}

/**
 * **Whether the day is stopped, as E-6 reads it now** (GUARD-READ-1, D-1147) — the executor's own reading (`dayGateOf`,
 * `server/executor/day-reason.ts`) lent to the guard's status, the one source of "stopped" the page reads: R1's limit, R6 at
 * his most (its count and most), the mood gate (the mood that holds), R9's room below a live order's risk — the orders are
 * removed, the day not stopped — and his «پایان روز». In E-6's own order.
 */
export type DayGate =
  | { readonly rule: 'R1' }
  | { readonly rule: 'R6'; readonly n: number; readonly max: number }
  | { readonly rule: 'R29'; readonly mood: Mood }
  | { readonly rule: 'R9' }
  | { readonly rule: 'DAY_END' }

/**
 * **What the live guard is doing right now** — said on the day view beside its alerts, because a guard that is silent
 * must be telling apart from one that is not running (5L-A). Every way of not watching is its own state:
 *
 * - `off` — this process runs no guard (a test run, or `HAMRAH_LIVE_GUARD=off`).
 * - `starting` — the first read has not come back yet.
 * - `absent` — no connector, no terminal, or a connector from before `GET /live` existed (`route`).
 * - `unreadable` — something answered, and not in this shape: a defect, never shown as absence (D-241).
 * - `unbound` — the terminal is on a login no journal account is linked to. Nothing is guarded, and nothing guessed.
 * - `clock` — the broker's clock has never been measured for this login, so its day cannot be placed.
 * - `watching` — judging this account. `unavailable` names rules a fact was missing for; `unpriced`, open symbols the
 *   journal has no instrument for. `reader` is whether the recorder EA is reading the notify queue for this login —
 *   `never` on an account where no recorder runs, so no alert can reach his phone (5L-A-2). `no_recorder` names
 *   the rules that need the recorder's event files on an account that has none. `budget` is the daily risk budget
 *   as it stands (5L-B1): null when today's deals or the history were not read.
 */
export type GuardStatus =
  | { readonly state: 'off' | 'starting' | 'unreadable' | 'clock' }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' }
  | { readonly state: 'unbound'; readonly login: number }
  | {
      readonly state: 'watching'
      readonly account_id: string
      readonly login: number
      /** When it last judged, as an instant with his offset. */
      readonly at: string
      readonly broker_day: string
      readonly unavailable: readonly RuleId[]
      readonly unpriced: readonly string[]
      /** Of `unpriced`: this account defines the symbol at another scale than its terminal quotes (INSTR-1). */
      readonly scale_differs: readonly string[]
      readonly no_recorder: readonly RuleId[]
      readonly budget: BudgetStatus | null
      /** What the sizing panel reads beside the budget (5L-B2, `sizing-status.ts`). Null when today's deals were not read. */
      readonly sizing: SizingStatus | null
      /**
       * The prop firm's two limits as this judging measured them (PROP-1, `prop.ts`) — the strip's line and the sizing
       * cap read them, never a figure of their own. Null when today's deals or the history were not read.
       */
      readonly prop: PropFigures | null
      /**
       * The prop firm's daily and total drawdown as this judging measured them (PROP-2, `prop-drawdown.ts`) — the
       * strip's ceilings and the sizing cap read them. Null when today's deals were not read; absent from a status an
       * older server sent, which is "not measured" too.
       */
      readonly prop_drawdown?: PropDrawdown | null
      /**
       * «فردا معامله می‌کنم؟»'s rows as this judging measured them (SURVIVE-1, `shared/survive/tomorrow.ts`) — the strip
       * and the sizing panel judge them with `tomorrowAnswer`. Null when the day was not measured; absent from an older
       * server's status, which is "not measured" too.
       */
      readonly survive?: SurviveFacts | null
      /**
       * The day's trades against his most (GREEN-2, Q2) — positions, as R6 counts them (`positions-today.ts`). Null
       * when no most is set, or today's deals were not read.
       */
      readonly trades: { readonly n: number; readonly max: number } | null
      /**
       * The positions MetaTrader holds open on this login now (WAIT-1, D-789) — what the waiting list reads "flat" from.
       * Absent from an older server's status, which the list reads as "cannot tell", never as flat.
       */
      readonly open_positions?: number
      /**
       * The `POSITION:<n>` tickets of those positions, from the same read (UX-13C commit 8a, D-1164) — DISPLAY ONLY: a
       * #trade's live sign matches its own position ticket against them (D-1165). Never read as flat (`open_positions` is the
       * count), never a gate, never stored, never sent to MetaTrader. Absent from an older server's status, which a reader
       * takes as "cannot be told" — as it takes `[]`: never "closed", never "flat".
       */
      readonly open_tickets?: readonly string[]
      /**
       * When the guard last wrote a card by itself (5L-B) — null until it has, in this run of the journal. The day
       * view re-reads its cards and the reconciliation when this moves.
       */
      readonly recorded_at: string | null
      /**
       * When the tick last stored a stop or target move (FIELD-1G, D-623) — null until it has, in this run. The day
       * view re-reads when this moves, as it does for `recorded_at`, so the moves on screen are the ones kept.
       */
      readonly moves_at: string | null
      /**
       * How many of this run's looks wrote by themselves — a card (`recorded_at`) or a stop or target move (`moves_at`).
       * The day view re-reads when it moves, beside those two: they are instants, and under the simulator the PLAYED one,
       * so a second write while the replay stands still, or within one played minute, leaves them where they were and
       * its card never appeared (D-1176). 0 until the first write. Display only: never stored, never a gate. Absent from
       * an older server's status.
       */
      readonly writes?: number
      /**
       * When SIG-A's shadow pass last kept a signal or a 09:30 proposal (D-856) — null until it has, in this run; absent
       * from an older server's status. The day view re-reads its shadow list and the context's proposal when it moves.
       */
      readonly signals_at?: string | null
      /**
       * When SIG-A's condition engine last kept a rule that fired on a plan (D-860) — null until it has, in this run;
       * absent from an older server's status. The day view re-reads its plans' lines and the strip's when it moves.
       */
      readonly conditions_at?: string | null
      /**
       * When BRK-1's pass last filled a card's breakout snapshot (D-872) — null until it has, in this run; absent from an
       * older server's status. The day view re-reads its cards' breakout lines when it moves.
       */
      readonly breakouts_at?: string | null
      readonly day_pnl_minor: number | null
      readonly balance_at_day_start_minor: number | null
      /**
       * What the day is judged from (TERM-1 item 00, D-829): `opening` — the account was first funded today, so its
       * opening balance; `unknown` — no basis, so nothing that is a percentage of one is judged. Null when today's deals
       * were not read; absent from an older server's status, which is the same.
       */
      readonly day_basis?: 'day-start' | 'opening' | 'unknown' | null
      readonly reader: ReaderState
      /** The recorder's news calendar for this login (5L-D): none read, not rewritten for two hours, or fresh. */
      readonly calendar: 'none' | 'stale' | 'fresh'
      /** Symbols of armed price alerts the guard could not check on its last look: no usable quote (5L-D). */
      readonly price_unjudged: readonly string[]
      /**
       * What the size's weight reads from MetaTrader (CTX-1, D-560): the currencies with a high-impact release within
       * ±30 minutes (null — the calendar is not fresh, «نامعلوم»), and whether rule 15c's drawdown is active (null —
       * the history or today's deals were not read).
       */
      readonly weights: { readonly news_active: readonly string[] | null; readonly drawdown_active: boolean | null }
      /**
       * «خواندن دوباره»'s answer (GUARD-READ-1, D-1147): the asked count the latest deals read that landed connected took
       * (`read-asks.ts`) — a press is read once this reaches the count its route answered — and that read's moment, for
       * display only. Null before any read landed in this run of the journal; absent from an older server's status.
       */
      readonly deals_asked?: number | null
      readonly deals_at?: string | null
      /**
       * Whether the day is stopped, as E-6 reads it at this judging (`DayGate`): null — not stopped. Absent from an older
       * server's status, and when the reading could not be made — the page then reads his «پایان روز» alone.
       */
      readonly day_gate?: DayGate | null
      /**
       * The most a new plan may risk per symbol at this judging, and the day's losing trades (SIZE-CEIL-1, D-1253, `ceiling.ts`).
       * No rule and no gate reads it. Absent from an older server's status, and when it could not be read.
       */
      readonly ceilings?: Ceilings
    }
