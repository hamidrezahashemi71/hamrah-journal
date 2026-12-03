import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import type { Account, AccountWithBalance } from '../../../shared/schemas/account.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * Every account request the client makes, in one place.
 *
 * The calls go through the typed client, so a route rename on the server breaks this file at
 * compile time rather than at runtime (D-007).
 */

export interface AccountChildCounts {
  cards: number
  images: number
  /** His saved daily reviews (0031): they go with the account, and the confirmation says how many. */
  reviews: number
  /** His price alerts (0032): they go with the account too. */
  price_alerts: number
  /** The days he gave a context (0033), a day changed twice counted once (§63 Q4); every call goes with the account. */
  contexts: number
  /** The reminders on its notes (0035), done ones too: they go with the account (rule 6). */
  reminders: number
  /** His tags (0036), archived ones too: they are the account's, and go with it (rule 6, FIELD-1D plan dialog Q4). */
  tags: number
  /** The edits in its cards' history (0037), counted in saves after each card's creation (rule 6, FIELD-1E). */
  revisions: number
  /** His moods (0038), every one he set: they go with the account (rule 6, FIELD-1F plan dialog Q7). */
  moods: number
  /** The days he ended with «پایان روز» (0043): they go with the account (rule 6, GREEN-3 D). */
  day_ends: number
  /** His pauses of the trading day (0088, PAUSE-1): day facts, gone only with the account (rule 6). */
  pauses: number
  /** His chart levels not removed (0089, CHART-1): his typed words, gone only with the account (rule 6). */
  chart_levels: number
  /** The orders he sent from a plan (0044, EXEC-1); and of them the live ones, which deleting the account does not remove. */
  executor_orders: number
  /** The decisions about orders MetaTrader answered unclearly (0086, EXEC-SENT-1). */
  settlements: number
  live_orders: number
  /** Its own waiting-list tasks (0047, WAIT-1) — never the journal's, which belong to no account and stay. */
  wait_tasks: number
  ai_days: number
  /** Its own lessons (0059, MENTOR-1A) — never the journal's library, which belongs to no account and stays. */
  lessons: number
  /** The days of his «آیین پیش‌بازار» (0062, SMB7-C): a press, a No-Trade line or a finished routine — his own (rule 6). */
  routines: number
  /** The library's lessons that lose one of its tags (0082, TAG-2) — the lessons stay; its own are counted in `lessons`. */
  tagged_lessons: number
}

export interface AccountInput {
  name: string
  account_type: Account['account_type']
  broker: string
  currency: string
  opened_on: string
  initial_balance_minor: number
  /** Basis points, `100` = 1.00%; `null` for no warning (D-138). */
  risk_pct_max_bp: number | null
  /** Hundredths of R, `200` = 2.00; `null` for no warning. */
  rr_min_hundredths: number | null
  /** Basis points of the start-of-day balance, `300` = 3.00%; `null` for no limit (D-205). */
  daily_loss_max_bp: number | null
  /**
   * The broker account this journal account **is** — `null` until it is bound (D-244, migration 0008).
   *
   * Written from two places, and from nowhere else: the account form, which is the deliberate escape
   * hatch for a change of broker, and the day sync's one-time question. Never bound silently.
   */
  mt5_account_number: number | null
}

/** Every account, each with its balance now (23B-1d) — derived by the server, never by this client. */
export async function listAccounts(signal: AbortSignal): Promise<AccountWithBalance[]> {
  return unwrap<AccountWithBalance[]>(await api.api.accounts.$get(undefined, { init: { signal } }))
}

/** Archive an account, or put it back on the list (UX-1 item 4, D-366): one stamp, nothing else moves. */
export async function archiveAccount(id: string): Promise<Account> {
  return announced(unwrap<Account>(await api.api.accounts[':id'].archive.$post({ param: { id } })))
}

export async function unarchiveAccount(id: string): Promise<Account> {
  return announced(unwrap<Account>(await api.api.accounts[':id'].unarchive.$post({ param: { id } })))
}

export async function createAccount(input: AccountInput): Promise<Account> {
  return announced(unwrap<Account>(await api.api.accounts.$post({ json: input })))
}

export async function updateAccount(id: string, input: Partial<AccountInput>): Promise<Account> {
  return announced(unwrap<Account>(await api.api.accounts[':id'].$patch({ param: { id }, json: input })))
}

/** The true counts, read before a delete is offered — never a generic "are you sure?". */
export async function readAccountCounts(
  id: string,
  signal: AbortSignal,
): Promise<AccountChildCounts> {
  return unwrap<AccountChildCounts>(
    await api.api.accounts[':id'].counts.$get({ param: { id } }, { init: { signal } }),
  )
}

export async function deleteAccount(id: string): Promise<AccountChildCounts> {
  return announced(unwrap<AccountChildCounts>(await api.api.accounts[':id'].$delete({ param: { id } })))
}

/** The account's `#balance` cards before its first trade (23B-5, D-361) — what changing its initial balance warns about. */
export async function readOpeningBalanceCards(id: string): Promise<Card[]> {
  const answer = await unwrap<{ opening_balance_cards: Card[] }>(await api.api.accounts[':id'].$get({ param: { id } }))
  return answer.opening_balance_cards
}
