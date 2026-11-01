import type { EveningReason } from '../../shared/ai/wire.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { eveningAsked, qualityAsked } from '../repository/ai-threads.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { makeEveningDraft, type EveningDeps } from './evening.ts'
import { noteOf } from './morning-notes.ts'
import { makeQualityLabels, type QualityReason } from './quality.ts'

/**
 * **The evening draft, by itself** (AI-1C, D-827; the owner's input of 2026-10-30) — run by the server's one loop on
 * every tick, beside the morning card's pass (the loop is the only timer, D-386).
 *
 * Due once the broker day is ended with «پایان روز». **Once per broker day, by construction**: the day's thread holding
 * the evening mark is the fact, so after one call — answered or failed — the pass finds nothing to do; «پیش‌نویس مرور»
 * asks again on his press. A gate that is shut now (a position open, another answer coming, the ALERT window) is tried
 * again on the next tick; a refusal that read the day or counted the input stands for the day, as the morning card's.
 *
 * **Then the blind quality call** (SIG-A engine, D-860): once the day's draft was tried — made, failed, or refused for
 * the day — one call labels the day's signals and plans; once per broker day, its mark the fact, by the same rules of
 * what is tried again. Never on a press.
 */
const TRIED_AGAIN: ReadonlySet<EveningReason> = new Set([
  'SIM', 'NO_KEY', 'KEY_EXPIRED', 'POSITION', 'BUDGET', 'NO_WINDOW', 'OUTSIDE_GATES', 'BUSY', 'NO_DAY', 'NOT_EVENING', 'NOT_ENDED',
])
/** The quality call waits, besides, for the session's end (15:13 broker) and a measured broker clock. */
const QUALITY_TRIED_AGAIN: ReadonlySet<QualityReason> = new Set<QualityReason>([...TRIED_AGAIN, 'SESSION', 'NO_CLOCK'])

export function createEveningPass(deps: EveningDeps & { readonly report?: (cause: unknown) => void }) {
  const running = new Set<string>()
  /** The quality call's last refusal per account, for its day: one that stands for the day is not asked again. */
  const qualityNotes = new Map<string, { readonly day: string; readonly reason: QualityReason }>()

  function run(accountId: string, call: () => Promise<unknown>): void {
    running.add(accountId)
    void call()
      .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
      .finally(() => { running.delete(accountId) })
  }

  return {
    tick(now: Date): void {
      if (deps.sim) return
      for (const account of listAccounts(deps.db)) {
        if (account.archived_at !== null || account.mt5_account_number === null || running.has(account.id)) continue
        const day = headerCallDay(deps.db, account, now)
        if (day === null || getDayEnd(deps.db, account.id, day) === null) continue
        const note = noteOf(deps.eveningNotes, account.id, day)
        const draftTried = eveningAsked(deps.db, account.id, day) || (note !== null && !TRIED_AGAIN.has(note.reason))
        if (!draftTried) {
          run(account.id, () => makeEveningDraft(deps, account))
          continue
        }
        const quality = qualityNotes.get(account.id)
        if (qualityAsked(deps.db, account.id, day) || (quality?.day === day && !QUALITY_TRIED_AGAIN.has(quality.reason))) continue
        run(account.id, async () => {
          const outcome = await makeQualityLabels(deps, account)
          if (outcome.state === 'refused') qualityNotes.set(account.id, { day, reason: outcome.reason })
          else qualityNotes.delete(account.id)
        })
      }
    },
  }
}
