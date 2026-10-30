import type { EveningReason } from '../../shared/ai/wire.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { eveningAsked } from '../repository/ai-threads.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { makeEveningDraft, type EveningDeps } from './evening.ts'
import { noteOf } from './morning-notes.ts'

/**
 * **The evening draft, by itself** (AI-1C, D-827; the owner's input of 2026-10-30) — run by the server's one loop on
 * every tick, beside the morning card's pass (the loop is the only timer, D-386).
 *
 * Due once the broker day is ended with «پایان روز». **Once per broker day, by construction**: the day's thread holding
 * the evening mark is the fact, so after one call — answered or failed — the pass finds nothing to do; «پیش‌نویس مرور»
 * asks again on his press. A gate that is shut now (a position open, another answer coming, the ALERT window) is tried
 * again on the next tick; a refusal that read the day or counted the input stands for the day, as the morning card's.
 */
const TRIED_AGAIN: ReadonlySet<EveningReason> = new Set([
  'SIM', 'NO_KEY', 'KEY_EXPIRED', 'POSITION', 'BUDGET', 'NO_WINDOW', 'OUTSIDE_GATES', 'BUSY', 'NO_DAY', 'NOT_EVENING', 'NOT_ENDED',
])

export function createEveningPass(deps: EveningDeps & { readonly report?: (cause: unknown) => void }) {
  const running = new Set<string>()
  return {
    tick(now: Date): void {
      if (deps.sim) return
      for (const account of listAccounts(deps.db)) {
        if (account.archived_at !== null || account.mt5_account_number === null || running.has(account.id)) continue
        const day = headerCallDay(deps.db, account, now)
        if (day === null || getDayEnd(deps.db, account.id, day) === null || eveningAsked(deps.db, account.id, day)) continue
        const note = noteOf(deps.eveningNotes, account.id, day)
        if (note !== null && !TRIED_AGAIN.has(note.reason)) continue
        running.add(account.id)
        void makeEveningDraft(deps, account)
          .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
          .finally(() => { running.delete(account.id) })
      }
    },
  }
}
