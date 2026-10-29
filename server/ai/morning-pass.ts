import type { MorningRefusal } from '../../shared/ai/wire.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { morningAsked } from '../repository/ai-threads.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { makeMorningCard, type MorningDeps } from './morning.ts'
import { morningNoteOf } from './morning-notes.ts'

/**
 * **The morning card, by itself** (AI-1B, D-807; the owner's input of 2026-10-28) — run by the server's one loop on
 * every tick, beside the reminders' and the sweep's passes (the loop is the only timer, D-386).
 *
 * Due in the 30 minutes before the account's first allowed hour, his local clock (R7) — no allowed hours, no card, as
 * AI-1A ruled for the MORNING gate. **Once per broker day, by construction**: the day's thread holding the morning's
 * question row is the mark, so after one call the pass finds nothing to do. A refusal that read the bars or counted
 * the input is kept for the day (`notes`) and not tried again by the pass — the budget, the symbol, the bars, the key —
 * so a short budget does not read 30 days of bars every five seconds; «کارت صبح» still asks again on his press. A gate
 * that is shut now (a position open, another answer coming) is tried again on the next tick inside the window.
 */
export const MORNING_LEAD_MINUTES = 30
const DAY_MINUTES = 24 * 60

/** Whether `localMinute` lies in `[from − 30, from)`, across midnight when the window starts just after it. */
export function morningDue(localMinute: number, allowedFromMinute: number | null): boolean {
  if (allowedFromMinute === null) return false
  const start = (allowedFromMinute - MORNING_LEAD_MINUTES + DAY_MINUTES) % DAY_MINUTES
  return start < allowedFromMinute ? localMinute >= start && localMinute < allowedFromMinute : localMinute >= start || localMinute < allowedFromMinute
}

/**
 * The refusals the pass tries again: the gate's, judged before anything is read — a position open, the key not yet
 * entered, another answer coming. Cheap to ask again, and each may change inside the window. Every other one stands.
 */
const TRIED_AGAIN: ReadonlySet<MorningRefusal['reason']> = new Set([
  'SIM', 'NO_KEY', 'KEY_EXPIRED', 'POSITION', 'BUDGET', 'NO_WINDOW', 'OUTSIDE_GATES', 'BUSY', 'NO_DAY', 'NOT_MORNING',
])

export function createMorningPass(deps: MorningDeps & { readonly report?: (cause: unknown) => void }) {
  const running = new Set<string>()
  return {
    tick(now: Date): void {
      if (deps.sim) return
      const minute = now.getHours() * 60 + now.getMinutes()
      for (const account of listAccounts(deps.db)) {
        if (account.archived_at !== null || account.mt5_account_number === null || running.has(account.id)) continue
        if (!morningDue(minute, getGuardSettings(deps.db, account.id).allowed_from_minute)) continue
        const day = headerCallDay(deps.db, account, now)
        if (day === null || morningAsked(deps.db, account.id, day)) continue
        const note = morningNoteOf(deps.notes, account.id, day)
        if (note !== null && !TRIED_AGAIN.has(note.reason)) continue
        running.add(account.id)
        void makeMorningCard(deps, account)
          .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
          .finally(() => { running.delete(account.id) })
      }
    },
  }
}
