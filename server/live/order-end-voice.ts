import { ORDER_END_FRESH_MS, orderEndToTell, type FreshOrderEnd, type OrderEndWhy } from '../../shared/live-guard/order-end.ts'
import { ORDER_END_WORDS, orderEndWhyText, type OrderEndWords } from '../../shared/live-guard/order-end-words.ts'
import { localDateTime } from '../../shared/time.ts'

/**
 * **An order of his plans that ended without a fill is told** (ORDER-END-1 part 2, D-1138; his ruling of 2026-11-26 14:49) —
 * one window through the one desktop door, with its own soft sound, closing itself after the tips' seconds (30 by default),
 * with the page open, hidden or closed; the day's page says the same in a toast (`plan-executor`'s scope).
 *
 * **A listener after the write, NOT on the order path** — the fill's own place (D-1098): every end is written by the executor's
 * synchronous pass, one of `loopTick`'s passes, committed when it returns; `loopTick` (`loop.ts`) calls the `after` listeners in
 * its `finally`, each in its own try. So this sees only committed rows, adds only its own milliseconds after the tick, and
 * cannot fail, delay or change the executor's pass. **It cannot write:** its dependencies are two read functions, the door and
 * the language — no `Db` (`order-end-voice.integration.test.ts` holds that by the source). No file of `server/executor/` knows it.
 *
 * **What is told** — `orderEndToTell` (pure, shared with the page): EXPIRED, REMOVED by its price condition or by the journal's
 * cancel; never his own cancel, a hand removal, a doubt, or an end more than `ORDER_END_FRESH_MS` old (a catch-up). **A restart
 * never replays one:** rows written before this run started are never read, nor an end whose own moment is before the start —
 * a cancel's refusal written after a restart stamps an old end again (data-integrity-reviewer's m1); an end during the restart
 * itself is lost, which fails closed (its card says it). **Once, keyed by the order's id** — an order ends
 * once; decided before the door is called (at most once), and decided too while the switch is off (`order_end_sound`, read at
 * that moment), so turning it on never tells an end late. All the ends of one tick (E-6's CANCEL_ALL) are one window, a line
 * each, one sound.
 */
export interface OrderEndDoor {
  say(request: { readonly lines: readonly string[]; readonly quiet: string; readonly mark: 'none'; readonly stay: 'timed'; readonly sound: 'end' }): void
}

export interface OrderEndVoiceDeps {
  /** The ended orders written since this instant — a read, and nothing else. */
  readonly freshOrderEnds: (sinceMs: number) => readonly FreshOrderEnd[]
  /** The account's `order_end_sound`, read at the moment it would speak. */
  readonly soundOn: (accountId: string) => boolean
  readonly door: OrderEndDoor
  readonly language: () => 'fa' | 'en'
  /** When this run of the server started: a row written before it is never told. */
  readonly startedAtMs: number
  /** A switch that cannot be read is reported and counts as off — the end is decided, never retried every tick. */
  readonly report?: (cause: unknown) => void
}

export interface OrderEndVoice {
  /** After the loop's tick, whatever it did: the ends written since, told once. */
  afterGuard(now: Date): void
}

/** One end's line: «13:10 · برداشته شد: Bid به 3564.50 رسید · XAUUSD خرید · P-CSSP2» — a missing part left out, never "null". */
export function orderEndLine(end: FreshOrderEnd, why: OrderEndWhy, endedMs: number, words: OrderEndWords): string {
  const order = [end.symbol, end.direction === null ? null : words.side[end.direction]].filter((part) => part !== null).join(' ')
  return words.line([localDateTime(new Date(endedMs).toISOString()).slice(11, 16), orderEndWhyText(why, words), order, end.plan_ref])
}

export function createOrderEndVoice(deps: OrderEndVoiceDeps): OrderEndVoice {
  const decided = new Set<string>()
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
      const words = ORDER_END_WORDS[deps.language()]
      const lines: string[] = []
      let quiet = ''
      for (const end of deps.freshOrderEnds(Math.max(deps.startedAtMs, nowMs - ORDER_END_FRESH_MS))) {
        if (decided.has(end.id) || Date.parse(end.updated_at) < deps.startedAtMs) continue
        // Decided before the door is called, told or not: an ended row is final — at most once, never late.
        decided.add(end.id)
        const told = orderEndToTell(end, nowMs)
        if (told === null || told.endedMs < deps.startedAtMs || !soundOn(end.account_id)) continue
        if (lines.length === 0 && end.ended_broker !== null) quiet = words.brokerTime(end.ended_broker.slice(11, 16))
        lines.push(orderEndLine(end, told.why, told.endedMs, words))
      }
      if (lines.length > 0) deps.door.say({ lines, quiet, mark: 'none', stay: 'timed', sound: 'end' })
    },
  }
}
