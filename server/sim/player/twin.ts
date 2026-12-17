import type { Account } from '../../../shared/schemas/account.ts'
import type { SimPlayer } from '../../../shared/schemas/sim-player.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import type { Db } from '../../db/connection.ts'
import { currentBalance } from '../../domain/balance.ts'
import { accountBoundTo, createAccount } from '../../repository/accounts.ts'
import { listBalanceAffectingCards } from '../../repository/cards.ts'
import { defineInstrument } from '../../repository/define-instrument.ts'
import { getInstrument, listInstruments } from '../../repository/instruments.ts'
import { addSimPlayer, PlayerRefused, twinOf } from '../../repository/sim-players.ts'

/**
 * **His SIM account's twin — the mechanical player's own ledger** (SIM-4, the owner's ruling R1), made at his first
 * switch-on, in one transaction:
 *
 * - **an account of type SIM, bound to the player's own login on the replay** (SIM-P1) — its terminal is the player's
 *   book, so the day sync's own binding check is "matching" there, and refuses his terminal's deals on it (D-244);
 * - **opening with his SIM account's balance at that moment** — derived from his cards (SPEC §4), never stored — and his
 *   currency, broker and first day; no risk % of its own: the player reads his account's, live;
 * - **his definitions of every symbol, copied whole** through the one writer of a definition (`defineInstrument`), with
 *   the evidence that vouched for each — the same broker and the same terminal (0027 copied rows across accounts so) —
 *   but never his risk frame (0094), which is his as his limits are;
 * - **the marker** (`sim_players`), switched off until the route has stepped its book to the clock.
 *
 * Its name says what it is (`MECHANICAL_NAME`, FARSI_COPY_REVIEW §106 Q3, the owner's ruling of 2026-11-02): Farsi,
 * «مکانیکی · <his SIM account's name>», his part in whatever script it has. Written once — a twin made before keeps its
 * name (D-885).
 */
export const MECHANICAL_NAME = 'مکانیکی'
const NAME_LIMIT = 60

export interface TwinMaking {
  readonly db: Db
  readonly his: Account
  /** The player's own login on the replay (`GET /sim/player`'s `account`). */
  readonly playerLogin: number
  readonly now: Date
  readonly newId: () => string
}

/**
 * **The player's login is held by another account** — the twin of a SIM account since deleted (its marker kept, its
 * cards the player's for good): a new twin cannot be bound beside it. Said, never solved by a delete of its own — the
 * orphan is his to delete under the accounts (data-integrity-reviewer, SIM-4b).
 */
export class TwinLoginHeld extends PlayerRefused {}

/** Made **off** (data-integrity-reviewer): the route steps its book to the clock first, and only then switches it on. */
export function ensureTwin({ db, his, playerLogin, now, newId }: TwinMaking): SimPlayer {
  const standing = twinOf(db, his.id)
  if (standing !== null) return standing
  const holder = accountBoundTo(db, playerLogin)
  if (holder !== null) throw new TwinLoginHeld(`the player's login ${String(playerLogin)} is held by «${holder.name}»`)
  const at = nowIsoWithOffset(now)
  return db.transaction((): SimPlayer => {
    const twin = createAccount(db, {
      id: newId(), name: `${MECHANICAL_NAME} · ${his.name}`.slice(0, NAME_LIMIT), account_type: 'SIM', broker: his.broker, currency: his.currency,
      opened_on: his.opened_on, initial_balance_minor: currentBalance(his.initial_balance_minor, listBalanceAffectingCards(db, his.id)),
      risk_pct_max_bp: null, rr_min_hundredths: null, daily_loss_max_bp: null, mt5_account_number: playerLogin, archived_at: null, created_at: at, updated_at: at,
    })
    for (const instrument of listInstruments(db, his.id)) copyDefinition(db, twin.id, instrument.symbol, his.id, at)
    const player: SimPlayer = { account_id: twin.id, of_account_id: his.id, is_on: false, switched_at: at, created_at: at }
    addSimPlayer(db, 'SIM', player)
    return player
  })()
}

/**
 * His definition of `symbol` onto the twin, when the twin has none yet (a symbol he defined after the twin was made). The
 * broker's figures only: his risk frame (0094) stays his, as the twin's account takes none of his limits above.
 */
export function copyDefinition(db: Db, twinId: string, symbol: string, hisId: string, at: string): boolean {
  const his = getInstrument(db, hisId, symbol)
  if (his === null || getInstrument(db, twinId, symbol) !== null) return false
  return defineInstrument(db, { ...his, account_id: twinId, risk_per_trade_bp: null, day_loss_max_bp: null, created_at: at, updated_at: at }).ok
}
