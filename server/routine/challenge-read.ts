import { challengeOf, type Challenge } from '../../shared/routine/challenge.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { readAnalyticsOn, tablesOf, withReadOnly } from '../analytics/read.ts'
import type { Db } from '../db/connection.ts'
import { tradeRows } from '../domain/stats/rows.ts'
import { listFinishedRoutineDays } from '../repository/day-routines.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'

/** Every read reaches back to the account's start, as the report's does — a trade's facts can need its earlier days. */
const ACCOUNT_START = '0000-01-01'

/**
 * **The 30-day one-setup challenge of an account, read** (SMB7-C, S7; the owner's rulings R2, R4) — for the line atop
 * «آمار». Its trades come through **the statistics' own readers** (`readAnalyticsOn` → `tablesOf` → `tradeRows`, on a
 * read-only connection), never a query of `v_trades_enriched` of its own: the view is STATS-1's to change, and the four
 * cells used here — `journal_day`, `setup`, `setup_outside` (SURVIVE-1's TradeStamps fact), `setup_named_after_close`
 * (D-1187) — are pinned by `challenge-read.integration.test.ts`. The finished routine days are the journal's own rows. Writes nothing.
 *
 * Off, or no setup list: nothing is read — `challengeOf` says which.
 */
export function readChallenge(deps: { readonly db: Db; readonly dbFile: string }, account: Account, today: string): Challenge {
  const settings = getGuardSettings(deps.db, account.id)
  const from = settings.setup_challenge_from
  const listOn = settings.allowed_setups !== null
  if (from === null || !listOn || from > today) return challengeOf({ from, listOn, today, trades: [], routineDays: new Set() })
  const trades = withReadOnly(deps.dbFile, (reader) => tradeRows(tablesOf(readAnalyticsOn(reader, { accountId: account.id, from: ACCOUNT_START, to: today }))))
  return challengeOf({ from, listOn, today, trades, routineDays: new Set(listFinishedRoutineDays(deps.db, account.id, from, today)) })
}
