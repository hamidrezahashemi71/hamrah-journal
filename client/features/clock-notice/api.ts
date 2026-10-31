import type { ClockChange } from '../../../shared/clock-history.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * The one-time notice that the broker's clock moved (day 23B-4). A journal read — the kept measurements, never
 * MetaTrader — asked on load and after every write, beside the reconciliation; never on a timer.
 */
export async function readClockChanges(accountId: string, signal: AbortSignal): Promise<readonly ClockChange[]> {
  const answer = await unwrap<{ changes: ClockChange[] }>(
    await api.api.accounts[':id']['clock-notice'].$get({ param: { id: accountId } }, { init: { signal } }),
  )
  return answer.changes
}

export async function dismissClockChange(accountId: string, change: ClockChange): Promise<void> {
  await unwrap<{ dismissed: boolean }>(
    await api.api['clock-notice'].dismiss.$post({
      json: { account_id: accountId, broker_day: change.broker_day, offset_minutes: change.to_minutes },
    }),
  )
  announceDayChanged()
}
