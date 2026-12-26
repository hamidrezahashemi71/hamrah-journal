import type { z } from 'zod'
import type { BudgetStatus } from '../live-guard/status.ts'
import type { Ceiling } from '../live-guard/ceiling.ts'
import type { PropDrawdown } from '../live-guard/prop-drawdown.ts'
import type { RuleId } from '../live-guard/facts.ts'
import type { DayContextSource, DayContextValue } from '../schemas/day-context.ts'
import type { PauseSpan } from '../schemas/day-pause.ts'
import type { EntryType } from '../schemas/entry-type.ts'
import type { ExecutorStatus } from '../schemas/executor-order.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { OrderType } from '../schemas/order-type.ts'
import type { InvalidationKind } from '../schemas/plan-rules.ts'
import type { PrepLevelKind } from '../schemas/prep.ts'
import type { AccountType, Direction, PlanSource } from '../schemas/primitives.ts'
import type { ProposalLabel, SignalStatusSchema } from '../schemas/signal.ts'
import type { ScanBar } from './bars.ts'
import type { BARS_STATES, CONNECTION_STATES, ENDED_REASONS, NOT_CONNECTED_REASONS, UNREAD_REASONS } from './schema.ts'
import type { LookOffsets } from './units.ts'

/**
 * **What one look of the market snapshot read, in the journal's own units** (SCAN-1, D-1193) — integers at their scales,
 * minor units, instants as ms and broker times as broker seconds. The composer (`state.ts`) prints them; the writer's
 * readers (commit 4) fill them from core's own readers. Only figures have a field here: no card text, note or tag (§6).
 */
export interface LookClock extends LookOffsets {
  readonly brokerDay: string
  readonly marketClosedDay: boolean
  readonly dayStartsAtMs: number
  readonly dayEndsAtMs: number
}

export interface BarsFacts {
  readonly file: string
  /** The closed bars the file on disk holds now — after a refused rename, the old file's, never the window in memory. */
  readonly onDisk: readonly ScanBar[]
  readonly state: (typeof BARS_STATES)[number]
  readonly unreadReason: (typeof UNREAD_REASONS)[number] | null
  readonly writeRefused: boolean
  readonly readAtMs: number | null
}

export interface DayFacts {
  readonly stoppedAtMs: number | null
  readonly paused: { readonly sinceMs: number; readonly untilMs: number; readonly span: PauseSpan } | null
  readonly moodGateAtMs: number | null
  readonly liveOrders: number
}

/** A play's name and version label; null for the built-in play «Main», which has none (SCAN-1 commit 4, D-1194). */
export interface Played { readonly name: string; readonly version: string | null }

export interface PlanFacts {
  readonly ref: string
  readonly symbol: string
  readonly side: Direction
  readonly entryType: EntryType | null
  readonly orderType: OrderType | null
  /** Its symbol's scale on the account; null: the account does not define it, and no price is printed. */
  readonly priceScale: number | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  readonly lotsHundredths: number | null
  readonly riskPctBp: number | null
  readonly expiryBrokerTime: number | null
  readonly structuralCancelScaled: number | null
  readonly invalidation: { readonly kind: InvalidationKind; readonly levelScaled: number } | null
  readonly play: Played | null
  readonly planSource: PlanSource | null
  readonly fromSignalBrokerTime: number | null
  readonly writtenAtMs: number
  readonly executor: PlanOrderFacts | null
  /** The second half's target; null on a one-target plan (PLAN-PARTS-2, D-1244). */
  readonly target2Scaled: number | null
  /** The two halves, each with its own target, lots and order; null on a one-target plan. */
  readonly halves: readonly { readonly half: 1 | 2; readonly targetScaled: number | null; readonly lotsHundredths: number | null; readonly executor: PlanOrderFacts | null }[] | null
}

/** An order sent from a plan, as the journal's ledger holds it. */
export interface PlanOrderFacts {
  readonly status: ExecutorStatus
  readonly orderTicket: string | null
  readonly expiresBrokerTime: number | null
  readonly cancelPriceScaled: number | null
  readonly mayBeLive: boolean
}

export interface PositionFacts {
  readonly position: LivePosition
  readonly tradeRef: string | null
  readonly planRef: string | null
}

export interface TradeFacts {
  readonly ref: string
  readonly planRef: string | null
  readonly symbol: string | null
  readonly side: Direction | null
  readonly priceScale: number | null
  readonly lotsHundredths: number | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  readonly avgExitScaled: number | null
  readonly openedAtMs: number
  readonly closedAtMs: number | null
  readonly state: 'open' | 'closed'
  readonly netMinor: number | null
  readonly rHundredths: number | null
  readonly mfeRHundredths: number | null
  readonly maeRHundredths: number | null
  readonly play: Played | null
  /** SETUP-BULK-1's fact; null with no play. */
  readonly namedAfterClose: boolean | null
  readonly pyramidId: string | null
  readonly legIndex: number | null
}

export interface RiskFacts {
  readonly readAtMs: number
  readonly budget: BudgetStatus | null
  readonly dayPnlMinor: number | null
  readonly balanceAtDayStartMinor: number | null
  readonly trades: { readonly n: number; readonly max: number } | null
  readonly prop: PropDrawdown | null
  readonly unavailable: readonly RuleId[]
  /** The file's own symbol's ceiling of a new plan; null when the guard's status names none. */
  readonly sizeCeiling: SizeCeilingFacts | null
}

/** `dayLosses`: the day's losing trades, two halves of one as one — null when the day is not wholly known. */
export type SizeCeilingFacts = Omit<Ceiling, 'symbol'> & { readonly dayLosses: number | null }

export interface JournalFacts {
  readonly writtenAtMs: number
  readonly clock: LookClock
  readonly connection: { readonly state: (typeof CONNECTION_STATES)[number]; readonly lastReadAtMs: number | null }
  readonly symbol: { readonly name: string; readonly priceScale: number }
  readonly bars: BarsFacts
  readonly day: DayFacts
  readonly plans: readonly PlanFacts[]
  readonly trades: readonly TradeFacts[]
  /** The day's prep levels of the file's symbol, at its scale. */
  readonly levels: { readonly computedAtBrokerTime: number; readonly items: readonly { readonly kind: PrepLevelKind; readonly priceScaled: number }[] } | null
  /** The day's shadow signals of the file's symbol, at its scale. */
  readonly signals: readonly {
    readonly brokerTime: number; readonly side: Direction; readonly entryScaled: number; readonly stopScaled: number; readonly targetScaled: number
    readonly status: z.infer<typeof SignalStatusSchema>; readonly planRef: string | null
  }[]
  readonly dayCalls: {
    readonly proposal: { readonly label: ProposalLabel; readonly computedAtMs: number } | null
    readonly calls: readonly { readonly context: DayContextValue; readonly setAtMs: number; readonly source: DayContextSource }[]
  }
  readonly news: {
    readonly calendar: 'none' | 'stale' | 'fresh'
    readonly writtenAtMs: number | null
    readonly events: readonly {
      readonly brokerTime: number; readonly currency: string; readonly name: string; readonly importance: 'HIGH' | 'MEDIUM'
      readonly windowFromBrokerTime: number; readonly windowToBrokerTime: number
    }[]
  }
}

export interface LiveFacts extends JournalFacts {
  readonly account: { readonly login: number; readonly currency: string; readonly type: AccountType; readonly balanceMinor: number; readonly equityMinor: number; readonly readAtMs: number }
  readonly risk: RiskFacts
  readonly positions: readonly PositionFacts[]
  readonly quote: { readonly bidScaled: number; readonly askScaled: number; readonly tickBrokerTime: number; readonly readAtMs: number } | null
  readonly forming: ScanBar | null
}

export interface NotConnectedFacts extends JournalFacts {
  readonly reason: (typeof NOT_CONNECTED_REASONS)[number]
}

export interface EndedFacts {
  readonly writtenAtMs: number
  readonly localOffsetMinutes: number
  /** Null when no clock is left — a deleted account's offsets went with it. */
  readonly brokerOffsetMinutes: number | null
  readonly login: number
  readonly symbol: string
  readonly reason: (typeof ENDED_REASONS)[number]
}
