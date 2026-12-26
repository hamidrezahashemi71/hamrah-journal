import { CANCEL_NOTICE_WORDS, cancelNoticeOf, type NamedOrder } from '../../shared/executor/cancel-notice.ts'
import { lotsOfOrder } from '../../shared/executor/order-pairs.ts'
import type { CancelRefusalCode } from '../../shared/executor/protocol.ts'
import { REFUSAL_WORDS } from '../../shared/executor/refusal-words.ts'
import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { listPlacedOfCancel } from '../repository/executor-cancels.ts'
import { getExecutorOrder } from '../repository/executor-orders.ts'

/**
 * **The desktop door, as the executor sees it** (EXEC-CANCEL-1, D-1090) — declared here, so the executor imports nothing of
 * `tips`: `server/live/mount.ts` hands it the journal's one door (`DeskDoor`, `server/tips/window.ts`), whose wider `say`
 * is assignable to this one. No switch: a refused cancel has none (his ruling of 2026-11-23 15:25).
 */
export interface CancelNoticeDoor {
  say(request: { readonly lines: readonly string[]; readonly quiet: string; readonly mark: 'danger'; readonly stay: 'until-closed' }): void
  /** The language the page last reported (`app-language.ts`). */
  language(): 'fa' | 'en'
}

/** A refusal this tick wrote — the cancel it answered, its code and MetaTrader's moment of it. */
export interface RefusedCancel {
  readonly cancelId: string
  readonly code: CancelRefusalCode
  /** As kept on the row (0083): only with a SEND_FAILED, in range. */
  readonly retcode: number | null
  /** The answer's `at_broker`, the broker's wall clock. */
  readonly atBroker: string
  /**
   * Whether it is said (EXEC-CANCEL-2, D-1100): `isLastRefusal` of the row as written — his own, a code no try can change,
   * the journal's last try — or no token, so no try can be written.
   */
  readonly last: boolean
  /** The journal's tries when it gave up (`triesSaidOf`): the sentence says them. */
  readonly tries: number | null
}

/** The orders of one moment said together: one account, one code, one retcode, one sentence. */
interface Said {
  readonly refusal: RefusedCancel
  readonly orders: NamedOrder[]
  atBroker: string
}

/**
 * **One desktop window per moment, naming the orders a refusal leaves in MetaTrader** (his rulings of 2026-11-23 14:34 and
 * 14:38) — run by the pass once every live order's answers of the tick are read, so an order a CANCEL_ALL removed in the
 * same tick is not named (data-integrity-reviewer's MAJOR 2, R11), and a refusal whose orders all ended is recorded and not
 * announced (R13). Once per refusal: the pass hands only refusals it wrote (`markCancelRefused` > 0) — a second tick, a
 * restart or a re-read hands none. **Only the last of a chain is said** (EXEC-CANCEL-2, D-1100): a journal cancel refused
 * with a try to come is said by the card's line alone. The tick's last refusals of one account, code, retcode and sentence
 * are one window naming their orders together — the two orders of one CANCEL_ALL, tried apart and given up in the same
 * tick, raise one (the reviewer's minor 14 on the plan); its quiet line is the latest answer's minute. A door that throws
 * is reported; the refusal stays written; nothing is retried.
 */
export function announceRefusals(deps: { readonly db: Db; readonly notice?: CancelNoticeDoor | undefined }, refusals: readonly RefusedCancel[], report: (cause: unknown) => void): void {
  const door = deps.notice
  if (door === undefined) return
  const moments = new Map<string, Said>()
  for (const refusal of refusals.filter((one) => one.last)) {
    try {
      for (const order of listPlacedOfCancel(deps.db, refusal.cancelId).map((id) => getExecutorOrder(deps.db, id)).filter((one) => one !== null)) {
        const key = [order.account_id, refusal.code, String(refusal.retcode), String(refusal.tries)].join('|')
        const plan = order.plan_card_id === null ? null : getCard(deps.db, order.plan_card_id)
        const said = moments.get(key) ?? { refusal, orders: [], atBroker: refusal.atBroker }
        said.orders.push({ symbol: plan?.symbol ?? null, direction: plan?.direction ?? null, lots_hundredths: plan === null ? null : lotsOfOrder(plan, order.part), ticket: order.order_ticket })
        if (refusal.atBroker > said.atBroker) said.atBroker = refusal.atBroker
        moments.set(key, said)
      }
    } catch (cause: unknown) {
      report(cause)
    }
  }
  for (const { refusal, orders, atBroker } of moments.values()) {
    try {
      const language = door.language()
      const { lines, quiet } = cancelNoticeOf({ ...refusal, orders, atBroker }, CANCEL_NOTICE_WORDS[language], REFUSAL_WORDS[language])
      door.say({ lines, quiet, mark: 'danger', stay: 'until-closed' })
    } catch (cause: unknown) {
      report(cause)
    }
  }
}
