import { ExitReasonSchema } from '../../../shared/schemas/exit-facts.ts'
import { EXITS_BY_RULE, ExitWhySchema, exitWhyOf, type ExitWhy } from '../../../shared/schemas/exit-why.ts'
import type { Execution } from '../../../shared/schemas/stats.ts'
import { scaledRatio } from './arithmetic.ts'
import type { TradeRow } from './rows.ts'

const NONE = '-'

/**
 * **Each close's one reason** — his `exit_why` when he gave one, else MetaTrader's `exit_reason` (`exitWhyOf`, GREEN-3
 * C); null when neither was read. The two columns hold one token per close, oldest first, `-` for none (D-793).
 */
export function closeReasons(trade: TradeRow): (ExitWhy | null)[] {
  const closes = Math.max(trade.exit_reason.length, trade.exit_why.length)
  return Array.from({ length: closes }, (_, index) => {
    const why = trade.exit_why[index] ?? NONE
    const reason = trade.exit_reason[index] ?? NONE
    return exitWhyOf({ exit_why: why === NONE ? null : ExitWhySchema.parse(why), exit_reason: reason === NONE ? null : ExitReasonSchema.parse(reason) })
  })
}

/**
 * **«اجرای پلن» — "how effectively did I execute the plan?"** (Toma, the brief's amendment A; D-896). Over every trade of
 * the range, open or closed: how many came from a plan, his adherence answer, how each close went (by his rule —
 * `EXITS_BY_RULE` — or otherwise), how many filled under a sizing-panel row, his mistake tags per trade, and how many
 * were off the account's setup list. Counts with their n; no figure is a judgement.
 */
export function executionOf(trades: readonly TradeRow[]): Execution {
  const reasons = trades.filter((trade) => trade.closed).flatMap(closeReasons)
  const byReason = new Map<string, number>()
  for (const reason of reasons) if (reason !== null) byReason.set(reason, (byReason.get(reason) ?? 0) + 1)
  const answered = (answer: string): number => trades.filter((trade) => trade.plan_adherence === answer).length
  const mistakes = trades.reduce((total, trade) => total + trade.mistake_tags.length, 0)
  const byPlan = reasons.filter((reason) => reason !== null && EXITS_BY_RULE.includes(reason)).length
  const unread = reasons.filter((reason) => reason === null).length
  return {
    trades_n: trades.length,
    from_plan_n: trades.filter((trade) => trade.from_plan).length,
    adherence: { yes: answered('YES'), partly: answered('PARTLY'), no: answered('NO'), unanswered: trades.filter((trade) => trade.plan_adherence === null).length },
    exits: {
      closes_n: reasons.length,
      by_plan_n: byPlan,
      other_n: reasons.length - byPlan - unread,
      unread_n: unread,
      by_reason: ExitWhySchema.options.flatMap((reason) => {
        const n = byReason.get(reason)
        return n === undefined ? [] : [{ reason, n }]
      }),
    },
    gated_n: trades.filter((trade) => trade.gates.length > 0).length,
    gate_rows_n: trades.reduce((total, trade) => total + trade.gates.length, 0),
    mistakes_n: mistakes,
    mistakes_per_trade_hundredths: trades.length === 0 ? null : scaledRatio(mistakes, 100, trades.length),
    setup_outside_n: trades.filter((trade) => trade.setup_outside === true).length,
    setup_known_n: trades.filter((trade) => trade.setup_outside !== null).length,
  }
}
