import type { Account } from '../../../shared/schemas/account.ts'
import { api } from '../../api/client.ts'
import { unwrap } from '../../app/useResource.ts'

export interface DayCount {
  day: string
  count: number
}

export interface MonthView {
  month: string
  days: DayCount[]
  balance_minor: number
}

export async function readAccount(id: string, signal: AbortSignal): Promise<Account> {
  return unwrap<Account>(await api.api.accounts[':id'].$get({ param: { id } }, { init: { signal } }))
}

export async function readMonth(
  accountId: string,
  month: string,
  signal: AbortSignal,
): Promise<MonthView> {
  return unwrap<MonthView>(
    await api.api.accounts[':id'].months[':month'].$get(
      { param: { id: accountId, month } },
      { init: { signal } },
    ),
  )
}
