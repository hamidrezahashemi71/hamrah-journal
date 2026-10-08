import { CARD_KIND_LIST, type CardKindId } from '../../shared/card-kinds/index.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **What D-312's check reads — and only reads** (day 23B-1b). The owner runs it on his own journal before migration
 * 0014; a session never opens `data/`. `rb-check-cli.ts` opens the file read-only, and this asks for the columns his
 * journal holds **before** 0014, by name, so it cannot depend on a column the migration it precedes adds.
 *
 * Which kinds are which comes from the registry, never a literal: the kinds that move the balance today, and the kinds
 * that record a broker's costs without moving it — the ones R-b is about to count.
 */

const BALANCE_KINDS: readonly CardKindId[] = CARD_KIND_LIST.filter((kind) => kind.affectsBalance).map((kind) => kind.id)
const COST_KINDS: readonly CardKindId[] = CARD_KIND_LIST.filter(
  (kind) => !kind.affectsBalance && 'commission_minor' in kind.schema.shape,
).map((kind) => kind.id)

const slots = (ids: readonly unknown[]): string => ids.map(() => '?').join(', ')

export interface RbAccount {
  id: string
  name: string
  currency: string
  initial_balance_minor: number
}

/** A live card that records what the broker charged on it, and does not move the balance today. */
export interface RbCostCard {
  id: string
  account_id: string
  day: string
  occurred_at: string
  mt5_ticket: string | null
  symbol: string | null
  commission_minor: number | null
  swap_minor: number | null
}

/** A live card that moves the balance today. */
export interface RbBalanceCard {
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

export function readRbFacts(db: Db): RbFacts {
  const accounts = db
    .prepare('SELECT id, name, currency, initial_balance_minor FROM accounts ORDER BY name, id')
    .all() as RbAccount[]

  const costCards = db
    .prepare(
      `SELECT id, account_id, day, occurred_at, mt5_ticket, symbol, commission_minor, swap_minor FROM cards
       WHERE kind IN (${slots(COST_KINDS)}) AND ${visible('live')}
         AND (commission_minor IS NOT NULL OR swap_minor IS NOT NULL)
       ORDER BY account_id, day, occurred_at, id`,
    )
    .all(...COST_KINDS) as RbCostCard[]

  const balanceCards = db
    .prepare(
      `SELECT id, account_id, day, occurred_at, mt5_ticket, profit_minor, loss_minor, substr(body, 1, 60) AS body_start
       FROM cards WHERE kind IN (${slots(BALANCE_KINDS)}) AND ${visible('live')}
       ORDER BY account_id, day, occurred_at, id`,
    )
    .all(...BALANCE_KINDS) as RbBalanceCard[]

  return { accounts, costCards, balanceCards }
}
