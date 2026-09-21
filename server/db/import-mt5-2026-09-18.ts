/**
 * One-off backfill of 2026-09-18's MetaTrader executions, from `mt5-2026-09-18.json` beside it.
 *
 * Written because the fill (`PHASE2_MT5_FILL_SPEC.md`) is not live yet and a day's trading happened
 * outside the app. It is deliberately NOT a general importer, and it is meant to be deleted once the
 * connector fills cards itself.
 *
 * ## Why the rows are in a .json and not in this file
 *
 * A hand-typed backfill has to say which kind each row is, and naming a kind in `server/` is exactly
 * what `no-kind-literals.test.ts` refuses — rightly: that guard's own note says a growing SANCTIONED
 * list is evidence of the registry leaking, so adding this file to it would be the wrong fix.
 *
 * The walk in `shared/source-files.ts` reads `.ts`/`.tsx` only, which is the same boundary that
 * leaves `migrations/*.sql` alone, and for the same reason: a migration and a backfill are both
 * *frozen records of a moment*, not logic. So the kinds live in the data file, where they are opaque
 * strings, and the code below never names one and never branches on one — `CardKindIdSchema` inside
 * `CreateCardInputSchema` is what judges them, and `balanceAtPlan` asks the registry rather than
 * asking which kind it was handed.
 *
 * ## Three things it does not do
 *
 * 1. **It writes no `mt5_ticket`.** D-233: the namespace is written at the connector boundary from
 *    the MT5 function the value came from, and never inferred. Nothing here can say whether
 *    379255155 came from `positions_get` or `history_deals_get`, and a guess would either collide
 *    with the real fill later or slip past `idx_cards_ticket` and be counted twice. Every card is
 *    what it honestly is — hand-written, ticket NULL — carrying its ticket number in `body` so the
 *    pairing stays recoverable by eye.
 *
 * 2. **It does not touch `accounts.mt5_account_number`.** D-244: the terminal is the only thing that
 *    knows the login. The account's *name* contains 53080421; that is not the same as having read it.
 *
 * 3. **It records no costs.** There is no commission or swap column, so the derived balance lands
 *    above the terminal's. The script prints the gap rather than hiding it.
 *
 * ## Why it goes through the repository
 *
 * The assembly below is `POST /api/cards` in `http/app.ts`, line for line — same schema, same four
 * server-owned fields, same `createCard`. So a RESULT carrying a price, or a SHORT whose stop is on
 * the winning side, is refused here exactly as it would be through the route. `openDb` is the one
 * factory (`PRAGMA foreign_keys = ON`).
 *
 * The rows are listed chronologically because `balance_at_plan_minor` is derived per card in
 * insertion order: each trade must see the balance as it was when that position was opened.
 *
 * ## Running it
 *
 *   Stop `pnpm dev` first — on this machine two writers on one journal is D-089's hazard.
 *   pnpm db:import-mt5 --confirm
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { formatMinor } from '../../shared/money.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { currentBalance } from '../domain/balance.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import * as accounts from '../repository/accounts.ts'
import * as cards from '../repository/cards.ts'
import { openDb, type Db } from './connection.ts'
import { DB_FILE } from './paths.ts'

interface ImportFile {
  day: string
  terminal_balance_minor: number
  idempotency_marker: string
  correction: { card_id: string; entry_price_scaled: number; body: string }
  cards: unknown[]
}

if (!process.argv.includes('--confirm')) {
  console.error('Refusing to run without --confirm. Stop `pnpm dev` first, then:')
  console.error('  pnpm db:import-mt5 --confirm')
  process.exit(1)
}

const file = JSON.parse(
  readFileSync(new URL('./mt5-2026-09-18.json', import.meta.url), 'utf8'),
) as ImportFile

const db = openDb(DB_FILE)

/**
 * **Which account to import into — named by its MetaTrader login, never by its name** (day 18, D-244).
 *
 * The journal gained a second account, and this script's first version said *"Name the one to import
 * into"* with no flag behind it. The flag is `--login`, and the key is the login rather than the name
 * for the reason D-244 gives: **the login is the account's identity**, and a name can be renamed. A
 * backfill that picked its account by name would be a second definition of *this account* living beside
 * the fill's, which is how the two would eventually disagree.
 *
 * So this imports **only into the account bound to that login**. An unbound account is a refusal, not a
 * near-miss to be resolved by matching the name — an account named `Alpari-MT5-Demo-53080421` that is
 * not bound to 53080421 is precisely the state that proves a name is not an identity.
 */
const all = accounts.listAccounts(db)

function listAccounts(): void {
  for (const one of all) {
    const bound = one.mt5_account_number === null
      ? 'not bound to a MetaTrader account'
      : `--login=${String(one.mt5_account_number)}`
    console.error(`  ${one.name}  —  ${bound}`)
  }
}

/** Returns the account to import into, or exits. Written as a function so its result is not optional. */
function chooseAccount(): Account {
  const flag = process.argv.find((argument) => argument.startsWith('--login='))

  if (flag === undefined) {
    if (all.length === 1) return all[0]!
    console.error(`Found ${String(all.length)} accounts. Say which one with --login=<number>:`)
    listAccounts()
    console.error('\n  pnpm db:import-mt5 --confirm --login=53080421')
    process.exit(1)
  }

  const wanted = flag.slice('--login='.length)
  if (!/^[1-9][0-9]*$/.test(wanted)) {
    console.error(`--login takes the MetaTrader account number as digits, e.g. --login=53080421 (got "${wanted}").`)
    process.exit(1)
  }

  const bound = all.find((one) => one.mt5_account_number === Number(wanted))
  if (bound !== undefined) return bound

  console.error(`No journal account is linked to MetaTrader account ${wanted}. Nothing written.`)
  console.error('Link one first — open that account in MetaTrader and fill a plan, which reads the login')
  console.error('rather than trusting it typed; or set the MetaTrader account number on the account form.')
  console.error('\nThe accounts in this journal:')
  listAccounts()
  process.exit(1)
}

const account = chooseAccount()

console.log(`Importing into "${account.name}" (MetaTrader ${String(account.mt5_account_number ?? 'unbound')}).`)

/** Ticket numbers live in `body`, so a second run is caught by one of them already being there. */
if (cards.listCardsByDay(db, account.id, file.day).some((card) => card.body.includes(file.idempotency_marker))) {
  console.error(`Already imported — ${file.day} holds a card for ${file.idempotency_marker}. Nothing written.`)
  process.exit(1)
}

/**
 * `app.ts`'s `balanceAtPlan`, which is not exported. It asks the registry whether this kind declares
 * the column rather than asking which kind it is, so it needs no change when a fifth kind arrives —
 * and it is why nothing below has to branch.
 */
function balanceAtPlan(db: Db, kind: CardKindId): number | null {
  if (!Object.hasOwn(getCardKind(kind).schema.shape, 'balance_at_plan_minor')) return null
  return currentBalance(account.initial_balance_minor, cards.listBalanceAffectingCards(db, account.id))
}

/** `nowIsoWithOffset`, not `toISOString`: every stored instant here carries a written-out offset, and
 *  a lone `Z` from a backfill would be the only row shaped differently (shared/time.ts). */
const stamp = nowIsoWithOffset()

let written = 0

const importAll = db.transaction(() => {
  /**
   * **The correction edits a card by id, so it has to prove that card is in the account we chose.**
   *
   * `updateCard` takes an id and nothing else: given the wrong `--login`, this block would happily
   * rewrite the entry price of a card in the *other* account while the inserts landed here. An import
   * aimed at one account must never be able to edit a row in another.
   *
   * A mismatch **throws**, which rolls the whole transaction back — inserts included — because a
   * half-applied backfill is worse than none, and the mismatch itself is the finding: the card was
   * filed under a different account from the day's trades, and that wants looking at rather than
   * working around.
   */
  const target = cards.getCard(db, file.correction.card_id)

  if (target === null) {
    console.warn(`  ! card ${file.correction.card_id} not found — its entry price was left as it was`)
  } else if (target.account_id !== account.id) {
    const owner = all.find((one) => one.id === target.account_id)
    throw new Error(
      `card ${file.correction.card_id} belongs to "${owner?.name ?? target.account_id}", not to ` +
        `"${account.name}". Nothing was written. Either --login names the wrong account, or that card ` +
        `was filed under the wrong one — check before re-running.`,
    )
  } else {
    cards.updateCard(db, file.correction.card_id, {
      entry_price_scaled: file.correction.entry_price_scaled,
      body: file.correction.body,
    }, stamp)
  }

  for (const row of file.cards) {
    const input = CreateCardInputSchema.parse({ ...(row as object), account_id: account.id })
    const day = input.day ?? file.day

    cards.createCard(db, {
      ...input,
      day,
      occurred_at: input.occurred_at ?? stamp,
      timeframe: input.timeframe ?? null,
      body: input.body ?? '',
      profit_minor: input.profit_minor ?? null,
      loss_minor: input.loss_minor ?? null,
      balance_at_plan_minor: balanceAtPlan(db, input.kind),
      deleted_at: null,
      sort_index: nextSortIndex(cards.getMaxSortIndex(db, account.id, day)),
      id: randomUUID(),
      created_at: stamp,
      updated_at: stamp,
    })
    written += 1
  }
})

/**
 * A refusal from inside the transaction is a decision, not a crash, so it reads like the ones above
 * rather than as a stack trace. The rollback has already happened by the time this runs.
 */
try {
  importAll()
} catch (cause: unknown) {
  console.error(cause instanceof Error ? cause.message : String(cause))
  db.close()
  process.exit(1)
}

console.log(`Wrote ${written} cards to ${file.day}:`)
for (const card of cards.listCardsByDay(db, account.id, file.day)) {
  console.log(`  ${card.occurred_at.slice(11, 19)}  ${card.kind.padEnd(8)}  ${card.body.split('\n')[0] ?? ''}`)
}

const derived = currentBalance(account.initial_balance_minor, cards.listBalanceAffectingCards(db, account.id))
console.log(
  `\nderived ${formatMinor(derived)}  |  terminal ${formatMinor(file.terminal_balance_minor)}` +
  `  |  gap ${formatMinor(derived - file.terminal_balance_minor)}`,
)
console.log('The gap is commission and swap. The journal has no column for either — see PHASE2_MT5_FILL_SPEC.md.')

db.close()
