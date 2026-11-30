import { isNotPlaced } from '../../shared/executor/plan-orders.ts'
import { isDoubt, SETTLE_ABSENT_AFTER_MS } from '../../shared/executor/settle.ts'
import { CANCEL_ANSWER_MS, liveUntilMs, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'

/**
 * **The moments a settled — or unsettled — order needs one more read of MetaTrader, and how the guard learns of them**
 * (EXEC-SENT-1, D-1104; the plan's §2.4 item 4; data-integrity-reviewer's M1). The guard keeps a deals read until something
 * happens (`deals-cache.ts`), and a resting order changes neither the balance nor the positions: without this the reads
 * that settle a doubt, catch an order that turns up late and end an adopted one would never be made.
 *
 * **A count per account that only ever rises**, once for each due moment that passes while its row still needs it: the
 * deals cache reads again when it has risen — exactly one read per moment, however long it was away; a row settled or
 * ended asks for nothing more (its count is not taken back). A read that failed is the cache's to try again.
 *
 * - a doubt: a minute after the EA's answer — the first read that may say "not placed" (V9);
 * - a row settled not placed: a minute and five minutes after the decision, and its order's own end — the reads that catch
 *   it while it could still be live (the decision itself forces the first: it counts among the ends, `executorJudgings`);
 * - an adopted order (found PLACED): its own end, and `CANCEL_ANSWER_MS` after a cancel nobody answered — the EA answers
 *   only the cancel's own id when the order was already gone. Its first two unanswered cancels, and no more.
 *
 * **At most three in each state** (scope-warden). Kept in memory only: a restart reads at its first tick anyway.
 */
export const LOOK_AGAIN_AFTER_MS = 5 * 60_000
const CANCEL_READS = 2

export interface DueReads {
  /** Raises the account's count for every due moment of these rows that has passed and was not counted yet. */
  look(accountId: string, rows: readonly ExecutorOrder[], nowMs: number): void
  /** How many due moments of the account have passed — what the deals cache's key carries beside the ends. */
  of(accountId: string): number
}

interface Due {
  /** Names the moment, so it is counted once: the state, and what the moment is measured from. */
  readonly key: string
  readonly ms: number
}

/** The due moments of one row in the state it is in — those its own decision has not already been read after. */
function duesOf(row: ExecutorOrder): Due[] {
  if (isDoubt(row)) return [{ key: `doubt|${row.updated_at}`, ms: Date.parse(row.updated_at) + SETTLE_ABSENT_AFTER_MS }]
  if (row.settled_at === null) return []
  const decided = Date.parse(row.settled_at)
  const end: Due[] = liveUntilMs(row) > decided ? [{ key: `end|${row.status}`, ms: liveUntilMs(row) }] : []
  if (isNotPlaced(row)) return [{ key: `soon|${row.settled_at}`, ms: decided + SETTLE_ABSENT_AFTER_MS }, { key: `later|${row.settled_at}`, ms: decided + LOOK_AGAIN_AFTER_MS }, ...end]
  if (row.status !== 'PLACED') return []
  // A refused cancel asks for none: the EA found the order and says it is there.
  if (row.cancel_at === null || row.cancel_refusal !== null) return end
  return [...end, { key: `cancel|${row.cancel_at}`, ms: Date.parse(row.cancel_at) + CANCEL_ANSWER_MS }]
}

export function createDueReads(): DueReads {
  const counts = new Map<string, number>()
  const asked = new Map<string, Set<string>>()
  const spent = (done: ReadonlySet<string>, key: string): boolean =>
    done.has(key) || (key.startsWith('cancel|') && [...done].filter((one) => one.startsWith('cancel|')).length >= CANCEL_READS)
  return {
    look(accountId, rows, nowMs) {
      for (const row of rows) {
        const done = asked.get(row.id) ?? new Set<string>()
        for (const due of duesOf(row)) {
          if (due.ms > nowMs || spent(done, due.key)) continue
          done.add(due.key)
          asked.set(row.id, done)
          counts.set(accountId, (counts.get(accountId) ?? 0) + 1)
        }
      }
    },
    of: (accountId) => counts.get(accountId) ?? 0,
  }
}
