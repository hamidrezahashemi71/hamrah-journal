import type { PlanFill } from '../../shared/live-guard/plan-fill.ts'
import { formatScaled } from '../../shared/price.ts'
import { localDateTime } from '../../shared/time.ts'
import { FILL_WORDS, type FillWords } from './fill-words.ts'

/**
 * **A plan's fill is heard** (DESK-NOTIFY-1 part B, D-1098; the owner's note #N-86QQX item 16: "when a plan fills and its
 * #trade card is made, a sound plays"; his rulings of 2026-11-23 15:25 and 2026-11-24 06:55) — the journal's chime and one
 * window that stays until ×, through the one desktop door, with the page open, hidden or closed.
 *
 * **A listener after the write** (the plan's §1.2): the #trade is written by the guard's tick in one transaction committed
 * before its recording returns; `loopTick` (`loop.ts`) calls `afterGuard` in a `finally` after that tick, in its own try,
 * so it sees only committed rows, adds only its own milliseconds after the tick, cannot fail it, and runs even when the
 * guard throws after recording. **It cannot write:** its dependencies are two read functions, the door and the language —
 * no `Db` (`fill-voice.integration.test.ts` holds that by the source). It never reads the executor's ledger: a plan's fill
 * is said whether a cancel of its order was pending, refused or retried (EXEC-CANCEL-2's plan §14, given to this item).
 *
 * **What is said** — a #trade written from a plan (`from_plan_card_id`, a MetaTrader `DEAL:` ticket) that was created at or
 * after this run started (a restart never replays one), whose deal is at most `FILL_FRESH_MS` old (a catch-up is not news —
 * its card says it), not decided before in this run, and whose account's `fill_sound` is on at that moment. Not held by a
 * stopped day, an open position, a mute or the tips' cap (his ruling). A trade with no plan makes no sound. **Once, keyed by
 * the fill** — `(account, ticket)`, so a card made again for the same deal is not said again; decided before the door is
 * called (at most once), and decided too while the switch is off, so turning it on never says a fill late. All the fills of
 * one tick are one window, a line each, one chime.
 */
export const FILL_FRESH_MS = 120_000

/** A #trade written from a plan's fill — `listFreshPlanTrades`'s row (`shared/live-guard/plan-fill.ts`). */
export type FreshPlanTrade = PlanFill

const keyOf = (trade: FreshPlanTrade): string => `${trade.account_id}|${trade.mt5_ticket}`

/**
 * **Which fills to say now, pure** — and every key this decides, said or not (a switch off decides too). `decided` is the
 * run's set so far; nothing in it is said again.
 */
export function fillsToSay(trades: readonly FreshPlanTrade[], facts: {
  readonly nowMs: number
  readonly startedAtMs: number
  readonly decided: ReadonlySet<string>
  readonly soundOn: (accountId: string) => boolean
}): { readonly say: readonly FreshPlanTrade[]; readonly decided: readonly string[] } {
  const say: FreshPlanTrade[] = []
  const decided: string[] = []
  for (const trade of trades) {
    const key = keyOf(trade)
    if (facts.decided.has(key) || decided.includes(key)) continue
    if (Date.parse(trade.created_at) < facts.startedAtMs) continue
    if (facts.nowMs - Date.parse(trade.occurred_at) > FILL_FRESH_MS) continue
    decided.push(key)
    if (facts.soundOn(trade.account_id)) say.push(trade)
  }
  return { say, decided }
}

/** One fill's line: «14:22 · پر شد · XAUUSD فروش 0.08 · P-HGXW1» — a part that is missing is left out, never "null". */
export function fillLine(trade: FreshPlanTrade, words: FillWords): string {
  const order = [trade.symbol, trade.direction === null ? null : words.side[trade.direction], trade.volume_lots_hundredths === null ? null : formatScaled(trade.volume_lots_hundredths, 100)]
    .filter((part) => part !== null).join(' ')
  return [localDateTime(trade.occurred_at).slice(11, 16), words.filled, order, trade.plan_ref].filter((part) => part !== null && part !== '').join(' · ')
}

/** The window's quiet line: the first fill's broker minute, «12:52 بروکر»; none when its card has no broker stamp. */
export function fillQuiet(trade: FreshPlanTrade, words: FillWords): string {
  return trade.mt5_broker_time === null ? '' : words.brokerTime(trade.mt5_broker_time.slice(11, 16))
}

/** The door, as the fill sees it — declared here, so this file imports nothing of `tips` (the composition root hands it in). */
export interface FillDoor {
  say(request: { readonly lines: readonly string[]; readonly quiet: string; readonly mark: 'none'; readonly stay: 'until-closed'; readonly sound: 'fill' }): void
}

export interface FillVoiceDeps {
  /** The #trades written from a plan since this instant — a read, and nothing else. */
  readonly freshPlanTrades: (sinceMs: number) => readonly FreshPlanTrade[]
  /** The account's `fill_sound`, read at the moment it would speak. */
  readonly soundOn: (accountId: string) => boolean
  readonly door: FillDoor
  readonly language: () => 'fa' | 'en'
  /** When this run of the server started: a card written before it is never said. */
  readonly startedAtMs: number
  /** A switch that cannot be read is reported and counts as off — the fill is decided, never retried every tick. */
  readonly report?: (cause: unknown) => void
}

export interface FillVoice {
  /** After the guard's tick, whatever it did: the fills written since, said once. */
  afterGuard(now: Date): void
}

export function createFillVoice(deps: FillVoiceDeps): FillVoice {
  const decided = new Set<string>()
  // `created_at` is written in whole seconds (`nowIsoWithOffset`): a card of the start's own second is this run's, so the
  // start is read in whole seconds too (data-integrity-reviewer's note on the finished diff).
  const startedAtMs = Math.floor(deps.startedAtMs / 1000) * 1000
  const report = deps.report ?? console.error
  const soundOn = (accountId: string): boolean => {
    try {
      return deps.soundOn(accountId)
    } catch (cause: unknown) {
      report(cause)
      return false
    }
  }
  return {
    afterGuard(now) {
      const nowMs = now.getTime()
      const trades = deps.freshPlanTrades(Math.max(startedAtMs, nowMs - FILL_FRESH_MS))
      const chosen = fillsToSay(trades, { nowMs, startedAtMs, decided, soundOn })
      // Decided before the door is called: at most once, never twice.
      for (const key of chosen.decided) decided.add(key)
      const [first] = chosen.say
      if (first === undefined) return
      const words = FILL_WORDS[deps.language()]
      deps.door.say({ lines: chosen.say.map((trade) => fillLine(trade, words)), quiet: fillQuiet(first, words), mark: 'none', stay: 'until-closed', sound: 'fill' })
    },
  }
}
