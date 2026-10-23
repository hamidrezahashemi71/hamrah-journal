import { autoChoiceOf } from '../../shared/plan-sweep.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { applySweep, listStaleCards } from '../repository/plan-sweep-apply.ts'

/**
 * **The automatic sweep** (PLAN-SWEEP item 2) — run by the server's one loop on every tick, beside the reminders' pass
 * and whether or not a guard runs. For an account set to AUTO_WITHDRAW or AUTO_MISSED, every plan still open from an
 * earlier broker day is decided the moment the day turns, as `system`, with no dialog. ASK is the page's dialog and
 * this pass leaves it alone.
 *
 * **Once, by construction**: a decided plan is no longer open, so the next tick finds nothing — the pass keeps no
 * memory of its own. An account whose clock was never measured has no today, and nothing is swept.
 */
export interface SweepPass {
  tick(now: Date): number
}

export function createSweepPass(deps: { readonly db: Db; readonly newId: () => string; readonly report?: (cause: unknown) => void }): SweepPass {
  const { db, newId } = deps
  const report = deps.report ?? console.error
  // A plan its writer refuses (a rule the sweep did not foresee) is told once, not every five seconds (reviewer's note).
  const told = new Set<string>()
  return {
    /** Returns how many plans it decided — for the tests; the loop ignores it. */
    tick(now) {
      let decided = 0
      for (const account of listAccounts(db)) {
        const choice = autoChoiceOf(getGuardSettings(db, account.id).stale_plans)
        if (choice === null) continue
        const today = headerCallDay(db, account, now)
        if (today === null) continue
        // One plan, one transaction: a plan refused never holds the others back.
        for (const plan of listStaleCards(db, account.id, today)) {
          try {
            applySweep(db, { accountId: account.id, today, actor: 'system', instant: now, atWithOffset: nowIsoWithOffset(now), newId, choices: [{ card_id: plan.id, choice }] })
            decided += 1
          } catch (cause: unknown) {
            if (!told.has(`${plan.id}|${today}`)) report(cause)
            told.add(`${plan.id}|${today}`)
          }
        }
      }
      return decided
    },
  }
}
