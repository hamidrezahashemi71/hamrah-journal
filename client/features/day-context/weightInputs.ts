import { alignmentOf, callsFor, currentContext, referenceCalls } from '../../../shared/day-context/alignment.ts'
import { sizeWeight, type SizeWeight, type WeightSettings } from '../../../shared/day-context/weights.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import type { Grade } from '../../../shared/schemas/grade.ts'

/**
 * **What the size's weight is read from, gathered** (CTX-1, D-560): his weights (Settings), the day's calls, and what
 * the guard last read of MetaTrader — the news window and rule 15c's drawdown. Pure.
 *
 * `loading` and `failed` size nothing: a weight that could not be read is not 1.00. `none` — no account, so no day and
 * no context: the size is not weighted at all, and nothing is said about a weight. The guard's two readings, unlike
 * the journal's own rows, may be unknown — the guard is off, or watching another account — and are then said so.
 */
export type WeightInputs =
  | { readonly state: 'loading' | 'failed' | 'none' }
  | {
      readonly state: 'ready'
      readonly settings: WeightSettings
      readonly calls: readonly DayContext[]
      readonly newsActive: readonly string[] | null
      readonly drawdownActive: boolean | null
      /** His `HH:MM` of today's next release still ahead (WRAP-2 item 2d), or null — said while w_news is still 1.00. */
      readonly newsLater: string | null
    }

interface Read<T> { readonly data: T | null; readonly error: string | null }

export function weightInputsOf(accountId: string, settings: Read<WeightSettings>, calls: Read<{ readonly rows: readonly DayContext[] }>, guard: GuardStatus | null, newsLater: string | null = null): WeightInputs {
  if (settings.error !== null || calls.error !== null) return { state: 'failed' }
  if (settings.data === null || calls.data === null) return { state: 'loading' }
  const watched = guard !== null && guard.state === 'watching' && guard.account_id === accountId ? guard.weights : null
  return {
    state: 'ready', settings: settings.data, calls: calls.data.rows,
    newsActive: watched?.news_active ?? null, drawdownActive: watched?.drawdown_active ?? null, newsLater,
  }
}

/**
 * **The same inputs with the day's reference in place of the call in force** (UX-10B, D-1019): an adopted re-check left out,
 * for what stays on the 09:30 call — a prep level's grade and size.
 */
export function referenceWeights(inputs: WeightInputs): WeightInputs {
  return inputs.state === 'ready' ? { ...inputs, calls: referenceCalls(inputs.calls) } : inputs
}

/**
 * The weight of one size now: its direction against the latest call **on its own symbol** (DAY-SYMBOLS-1, D-1222) — another
 * symbol's call weighs nothing here. Null until the inputs are ready. `grade` is
 * a plan's own (PLAN-3, D-837) — absent, the rule's.
 */
export function weightFor(inputs: WeightInputs, size: { readonly direction: 'LONG' | 'SHORT'; readonly symbol: string; readonly drawdown: 'here' | 'in-limit'; readonly grade?: Grade | null }): SizeWeight | null {
  if (inputs.state !== 'ready') return null
  return sizeWeight({
    alignment: alignmentOf(size.direction, currentContext(callsFor(inputs.calls, size.symbol))?.context ?? null),
    symbol: size.symbol, settings: inputs.settings, newsActive: inputs.newsActive, drawdownActive: inputs.drawdownActive, drawdown: size.drawdown,
    ...(size.grade === undefined ? {} : { grade: size.grade }),
  })
}
