import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listBalanceAffectingCards } from '../repository/cards.ts'
import { listDayMoodsOf } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listUrgeMarks } from '../repository/plan-missed.ts'
import { listNamedAfterClose } from '../repository/setup-history.ts'
import type { AccountReads } from './derive/account.ts'

/** **One account's reads for its days' derived cells** (D-895) — once per account, however many days the scope holds. */
export function readAccountReads(db: Db, accountId: string): AccountReads {
  const account = getAccount(db, accountId)
  if (account === null) throw new Error(`no account ${accountId}`)
  return {
    initialBalanceMinor: account.initial_balance_minor,
    balanceCards: listBalanceAffectingCards(db, accountId),
    urgeMarks: listUrgeMarks(db, accountId),
    settings: getGuardSettings(db, accountId),
    moods: listDayMoodsOf(db, accountId),
    namedAfterClose: listNamedAfterClose(db, accountId),
  }
}
