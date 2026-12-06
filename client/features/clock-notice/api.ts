import type { ClockChange } from '../../../shared/clock-history.ts'
import { BrokerClockNowSchema, type BrokerClockNow } from '../../../shared/schemas/broker-clock-now.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * What the clock-notice read answers: the changes of the broker's clock he has not dismissed (23B-4), and the account's
 * broker clock now (CLOCK-1 C1, D-1166) — `null` when that field did not parse, which the day's clock reads as an
 * unread clock, never as a clock to guess from.
 */
export interface ClockNoticeAnswer {
  readonly changes: readonly ClockChange[]
  readonly clock: BrokerClockNow | null
}

/**
 * The one-time notice that the broker's clock moved (day 23B-4), and the broker's clock now (D-1166). A journal read —
 * the kept measurements, never MetaTrader — asked on load and after every write, beside the reconciliation; never on a
 * timer of its own (the day's clock asks it again only while its offset is not today's — CLOCK-1 §1.1).
 */
export async function readClockNotice(accountId: string, signal: AbortSignal): Promise<ClockNoticeAnswer> {
  const answer = await unwrap<{ changes: ClockChange[]; clock?: unknown }>(
    await api.api.accounts[':id']['clock-notice'].$get({ param: { id: accountId } }, { init: { signal } }),
  )
  const clock = BrokerClockNowSchema.safeParse(answer.clock)
  return { changes: answer.changes, clock: clock.success ? clock.data : null }
}

export async function dismissClockChange(accountId: string, change: ClockChange): Promise<void> {
  await unwrap<{ dismissed: boolean }>(
    await api.api['clock-notice'].dismiss.$post({
      json: { account_id: accountId, broker_day: change.broker_day, offset_minutes: change.to_minutes },
    }),
  )
  announceDayChanged()
}
