import type { AccountPerformance } from '../../../server/domain/performance.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { ClosedParts } from '../../../shared/closed-part.ts'
import type { ExitSlippages } from '../../../shared/exit-slippage.ts'
import type { LevelMovesByPosition } from '../../../shared/level-moves/timeline.ts'
import type { MistakeProposal } from '../../../shared/mistakes/index.ts'
import type { MistakeSuspect } from '../../../shared/mistakes/suspects/index.ts'
import type { CardPlanOffer } from '../../../shared/plan-build/offer.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { PlanHandHold } from '../../../shared/schemas/plan-hand-hold.ts'
import type { PlanSweep } from '../../../shared/schemas/plan-sweep.ts'
import type { Challenge } from '../../../shared/prop-challenge/challenge.ts'
import type { BreakoutSnapshot } from '../../../shared/schemas/breakout.ts'
import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'
import type { Tag } from '../../../shared/schemas/tag.ts'
import type { TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { DayWatchView } from '../../../shared/watch/view.ts'

export interface DayCount {
  day: string
  count: number
  /** The day's closed trades, and its net — null with none closed: the tab's tooltip and tint (D-573). */
  closed_n: number
  net_minor: number | null
}

export interface MonthView {
  month: string
  days: DayCount[]
  balance_minor: number
  /** The tile's change since the start and fall from the high — derived on the read, stored nowhere (D-558). */
  performance: AccountPerformance
  /** The prop challenge's progress, when he has set a phase (PROP-2, D-677) — derived on the read, stored nowhere. */
  challenge: Challenge | null
}

export async function readAccount(id: string, signal: AbortSignal): Promise<Account> {
  return unwrap<Account>(await api.api.accounts[':id'].$get({ param: { id } }, { init: { signal } }))
}

export async function readMonth(
  accountId: string,
  month: string,
  signal: AbortSignal,
): Promise<MonthView> {
  return unwrap<MonthView>(
    await api.api.accounts[':id'].months[':month'].$get(
      { param: { id: accountId, month } },
      { init: { signal } },
    ),
  )
}

export interface DayView {
  day: string
  cards: Card[]
  /**
   * Every card's images, keyed by card id.
   *
   * They ride along with the day rather than being fetched per card: a day renders every card it
   * holds, so asking per card is an N+1 that grows with how much was written — and the app has
   * no cache to absorb it by design (D-036).
   */
  images: Record<string, CardImage[]>
  /** The day's plans closed by MetaTrader's order state or withdrawn by him (23B-5) — read with the day, like images. */
  closures: PlanClosure[]
  /** The cards that settle this day's cards, from any day, keyed by the settled card's id (UX-2, D-382). */
  settlements: Record<string, Card[]>
  /** The mistake tags the live guard's alerts offer on this day's trades (session 6) — derived on the read, stored nowhere. */
  mistake_proposals: MistakeProposal[]
  /**
   * The mistake tags a closed trade's own stored facts suggest (SMB7-A, D-927) — derived on the read, stored nowhere;
   * absent from an older server.
   */
  mistake_suspects?: MistakeSuspect[]
  /**
   * The slippage of each stop or target fill on screen — this day's results and the ones in `settlements` — keyed by
   * the settling card's id (EXIT-PRICE part 1, D-462). Derived on the read, stored nowhere; absent from an older server.
   */
  exit_slippage?: ExitSlippages
  /** "1.65 of 3.30" for each card on screen that closed only a part of its trade, keyed like the slippage (UX-5, D-498). */
  closed_parts?: ClosedParts
  /** Each position's stop and target moves, keyed by its ticket (STOP-HIST-1, D-571); absent from an older server. */
  level_moves?: LevelMovesByPosition
  /** Each card's own tags, as ids in his order, keyed by card id; a card with none has no key (FIELD-1D, D-593). */
  tags?: Record<string, string[]>
  /** The account's every tag, archived ones too — the chips' names and colours, the picker's and the filter's lists. */
  tag_list?: Tag[]
  /** How many saves changed each card after its creation; a card with none has no key (FIELD-1E, D-606). */
  revision_counts?: Record<string, number>
  /** Each of the day's trades' entry stamps, keyed by card id — derived, stored nowhere; absent from an older server (GREEN-1). */
  trade_stamps?: Record<string, TradeStamps>
  /** WATCH-1 (D-955): was the journal watching this day — null for an account never watched; absent from an older server. */
  watch?: DayWatchView | null
  /** PLAN-3: what each saved #analysis offers «ساخت #plan», keyed by card id. */
  plan_offers?: Record<string, CardPlanOffer>
  /** PREP-1: what sits under each prep card — SIG-A beside it, its four levels, his press, the day fact; absent from an older server. */
  prep?: Record<string, PrepCardView>
  /** The sweep rows that closed the day's plans (PLAN-SWEEP) — the card's «خودکار …» line; absent from an older server. */
  plan_sweeps?: PlanSweep[]
  /** Each plan's requests to the executor, newest first (EXEC-1) — the status line; absent from an older server. */
  executor_orders?: ExecutorOrder[]
  /** The plans he placed by hand, held open or released (UX-11A2, 0078) — «دستی گذاشتم»'s line; absent from an older server. */
  hand_holds?: PlanHandHold[]
  /** The day's plans' rules that fired, whatever day each fired on (SIG-A engine, D-860); absent from an older server. */
  plan_conditions?: PlanConditionEvent[]
  /** Each #plan's and #trade's breakout snapshot (BRK-1, D-873); absent from an older server. */
  breakouts?: BreakoutSnapshot[]
  /** Each of the day's trades taken from a shadow signal, its backtest beside it (SIG-C, D-889); absent from an older server. */
  reconciliations?: SignalReconciliation[]
  /** What each #live of the day was born from — its trade's revision, keyed by the #live's id (LIVE-1); absent from an older server. */
  live_events?: Record<string, LiveEvent>
  /** Keyed by the id of cards that moved the balance — see CardList. */
  balances: Record<string, number>
  balance_minor: number
  /** The net of the results filed under this day, and the balance it started from — the daily limit's two figures (D-205). */
  day_net_minor: number
  balance_at_day_start_minor: number
}

export async function readDay(
  accountId: string,
  day: string,
  signal: AbortSignal,
): Promise<DayView> {
  return unwrap<DayView>(
    await api.api.accounts[':id'].days[':day'].$get(
      { param: { id: accountId, day } },
      { init: { signal } },
    ),
  )
}
