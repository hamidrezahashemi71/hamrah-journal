import type { Card } from './schemas/card.ts'
import type { ConfirmationHistory } from './schemas/instrument-history.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **What every journal held in `instruments` before migration 0027** (INSTR-1, D-481 …) — the two rows migrations
 * 0002 and 0013 seeded. They are not a default and nothing offers them to a new account: they are a fact about the
 * past, kept for the two things that need the past.
 *
 * - **A backup taken before 0027 holds no definitions**, because until then every account was priced by these two
 *   rows and no code could change a figure in them (D-272). So a restore of such a backup gives each account that
 *   holds a card naming a symbol exactly these, the rule 0027 itself applied to the journal it migrated.
 * - **A test's account** takes them the moment it is created (`server/test-support/temp-db.ts`), so the cards a test
 *   writes are priced as they always were. A real account never does: its definitions come from its own terminal.
 */
export const DEFINITIONS_BEFORE_0027 = [
  { symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 },
  { symbol: 'US30', price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1 },
] as const

type Figures = (typeof DEFINITIONS_BEFORE_0027)[number]

/** One of those rows as an account's own, with no evidence on it: a restore of an old backup never had any to keep (D-271b). */
export function definitionBefore0027(accountId: string, figures: Figures, at: string): Instrument {
  return {
    account_id: accountId,
    ...figures,
    value_source: 'SEEDED',
    confirmed_login: null,
    fill_login: null,
    fill_ticket: null,
    fill_open_price_scaled: null,
    fill_close_price_scaled: null,
    fill_volume_lots_hundredths: null,
    fill_profit_minor: null,
    spec_server: null,
    spec_login: null,
    spec_contract_value_per_unit_minor: null,
    spec_tick_value_per_unit_minor: null,
    max_lot: null,
    spec_read_at: null,
    risk_per_trade_bp: null,
    day_loss_max_bp: null,
    created_at: at,
    updated_at: at,
  }
}

/**
 * **The definitions a backup's cards need, when the backup holds none** — 0027's own rule: every account holding a
 * card that names a symbol takes both rows; an account with no such card takes neither. `at` stamps them.
 */
export function definitionsOfAnOlderBackup(cards: readonly Pick<Card, 'account_id' | 'symbol'>[], at: string): Instrument[] {
  const priced = [...new Set(cards.filter((card) => card.symbol !== null).map((card) => card.account_id))]
  return priced.flatMap((accountId) => DEFINITIONS_BEFORE_0027.map((figures) => definitionBefore0027(accountId, figures, at)))
}

/** What a backup's definitions and their history must satisfy, as `BackupSchema`'s issues (the FK's rule, said before a restore starts). */
export function definitionIssues(
  instruments: readonly Instrument[] | undefined,
  history: readonly ConfirmationHistory[],
  cards: readonly Pick<Card, 'account_id' | 'symbol'>[],
  accountIds: ReadonlySet<string>,
): { message: string; path: (string | number)[] }[] {
  const issues: { message: string; path: (string | number)[] }[] = []
  const key = (accountId: string, symbol: string): string => `${accountId} ${symbol}`
  const defined = new Set<string>()
  ;(instruments ?? []).forEach((row, index) => {
    if (!accountIds.has(row.account_id)) issues.push({ message: `instrument ${row.symbol} belongs to an account that is not in this backup`, path: ['instruments', index, 'account_id'] })
    if (defined.has(key(row.account_id, row.symbol))) issues.push({ message: `instrument ${row.symbol} is defined twice on one account`, path: ['instruments', index, 'symbol'] })
    defined.add(key(row.account_id, row.symbol))
  })
  history.forEach((row, index) => {
    if (!defined.has(key(row.account_id, row.symbol))) issues.push({ message: `a confirmation of ${row.symbol} is about a definition that is not in this backup`, path: ['instrument_confirmation_history', index, 'symbol'] })
  })
  // Only a backup that carries its definitions is held to them: an older one takes 0027's rows on restore.
  if (instruments !== undefined) {
    cards.forEach((card, index) => {
      if (card.symbol !== null && !defined.has(key(card.account_id, card.symbol))) {
        issues.push({ message: `a card names ${card.symbol}, which its account does not define in this backup`, path: ['cards', index, 'symbol'] })
      }
    })
  }
  return issues
}
