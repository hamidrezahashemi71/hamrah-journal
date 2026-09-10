import type { Account } from '../../../shared/schemas/account.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { api } from '../../app/rpc.ts'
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

export interface DayView {
  day: string
  cards: Card[]
  /** Keyed by the id of cards that moved the balance — see CardList. */
  balances: Record<string, number>
  balance_minor: number
}

export async function readDay(
  accountId: string,
  day: string,
  signal: AbortSignal,
): Promise<DayView> {
  return unwrap<DayView>(
    await api.api.accounts[':id'].days[':day'].$get(
      { param: { id: accountId, day } },
      { init: { signal } },
    ),
  )
}
