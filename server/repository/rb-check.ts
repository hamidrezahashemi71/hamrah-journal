import type { BalanceCard } from '../../shared/card-kinds/balance.ts'
import { CARD_KIND_LIST, type CardKindId } from '../../shared/card-kinds/index.ts'
import type { BalanceColumn } from '../../shared/card-kinds/types.ts'
import type { Db } from '../db/connection.ts'

/**
 * **What D-312's check reads — and only reads** (day 23B-1b). The owner runs it on his own journal before migration
 * 0014; a session never opens `data/`. `rb-check-cli.ts` opens the file read-only, and this asks for the columns his
 * journal holds **before** 0014, by name, so it cannot depend on a column the migration it precedes adds.
 *
 * Which kinds are which comes from the registry's `balanceTerms`, never a literal (23B-1c, when R-b replaced the
 * `affectsBalance` flag): the kinds that count a net — the balance before R-b — and the kinds that count their own
 * commission, which R-b added.
 */

const counts = (column: BalanceColumn): readonly CardKindId[] =>
  CARD_KIND_LIST.filter((kind) => kind.balanceTerms.some((term) => term.column === column)).map((kind) => kind.id)
const BALANCE_KINDS = counts('profit_minor')
const COST_KINDS = counts('commission_minor')

const slots = (ids: readonly unknown[]): string => ids.map(() => '?').join(', ')

export interface RbAccount {
  id: string
  name: string
  currency: string
  initial_balance_minor: number
}

/**
 * A live card that records what the broker charged on it — R-b counts it. Carries every balance column (NULL where
 * its kind has none), so `balanceEffectMinor` prices it exactly as the balance does.
 */
export interface RbCostCard extends BalanceCard {
  id: string
  account_id: string
  day: string
  occurred_at: string
  mt5_ticket: string | null
  symbol: string | null
  commission_minor: number | null
  swap_minor: number | null
}

/** A live card that counts a net — the balance before R-b. */
export interface RbBalanceCard extends BalanceCard {
  id: string
  account_id: string
  day: string
  occurred_at: string
  mt5_ticket: string | null
  profit_minor: number
  loss_minor: number
  body_start: string
}

export interface RbFacts {
  accounts: RbAccount[]
  costCards: RbCostCard[]
  balanceCards: RbBalanceCard[]
}

/**
 * A journal **before 0014** is what this reads (D-329), so its soft delete is 0007's, written here as that schema had it:
 * `visible()` now names 0057's `live_of_card_id`, which such a journal does not have (`cards-visibility.test.ts`).
 */
const LIVE_IN_0013 = 'deleted_at IS NULL'

export function readRbFacts(db: Db): RbFacts {
  const accounts = db
    .prepare('SELECT id, name, currency, initial_balance_minor FROM accounts ORDER BY name, id')
    .all() as RbAccount[]

  const costCards = db
    .prepare(
      `SELECT id, kind, account_id, day, occurred_at, mt5_ticket, symbol, commission_minor, swap_minor,
              NULL AS profit_minor, NULL AS loss_minor FROM cards
       WHERE kind IN (${slots(COST_KINDS)}) AND ${LIVE_IN_0013}
         AND (commission_minor IS NOT NULL OR swap_minor IS NOT NULL)
       ORDER BY account_id, day, occurred_at, id`,
    )
    .all(...COST_KINDS) as RbCostCard[]

  const balanceCards = db
    .prepare(
      `SELECT id, kind, account_id, day, occurred_at, mt5_ticket, profit_minor, loss_minor, commission_minor, swap_minor,
              substr(body, 1, 60) AS body_start
       FROM cards WHERE kind IN (${slots(BALANCE_KINDS)}) AND ${LIVE_IN_0013}
       ORDER BY account_id, day, occurred_at, id`,
    )
    .all(...BALANCE_KINDS) as RbBalanceCard[]

  return { accounts, costCards, balanceCards }
}
