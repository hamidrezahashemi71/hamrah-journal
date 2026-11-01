import type { Account } from '../../shared/schemas/account.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createAccount, listAccounts, updateAccount } from '../repository/accounts.ts'
import { listTwinIds } from '../repository/sim-players.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { Instance } from './instance.ts'

/**
 * **The simulator's journal opens with its practice account, already bound to the replay's login** (SIM-2 item 00,
 * owner's first run F2/F4, D-741). On his first `pnpm sim` the journal had no account; he made one by hand, unbound, so
 * the live guard sat «بیکار» and never measured the broker's clock (`record-clock.ts` keeps a measurement only for a
 * bound account). The account is the replay's — `sim.json`'s, through `/snapshot` — so there is one source for it.
 *
 * `simAccountStep` decides, purely; `ensureSimAccount` reads the replay and writes through the repository. The only
 * write to existing data is binding the one unbound SIM account to the login (his hand-made one).
 */
export type SimAccountStep =
  | { readonly step: 'ready' }
  | { readonly step: 'link'; readonly id: string }
  | { readonly step: 'create' }
  | { readonly step: 'leave'; readonly why: string }

export function simAccountStep(accounts: readonly Account[], login: number, currency: string): SimAccountStep {
  const sim = accounts.filter((account) => account.account_type === 'SIM')
  // Bound already — archived or not: an archived one is his to put back, never a reason for a second.
  if (sim.some((account) => account.mt5_account_number === login)) return { step: 'ready' }
  if (sim.length === 0) return { step: 'create' }
  const unbound = sim.filter((account) => account.mt5_account_number === null && account.archived_at === null)
  const only = unbound[0]
  if (unbound.length === 1 && only !== undefined && sim.length === 1) {
    // Bound, its money would be the replay's: another currency is his to settle, not a bind's (data-integrity-reviewer).
    return only.currency === currency
      ? { step: 'link', id: only.id }
      : { step: 'leave', why: `its SIM account is in ${only.currency} and the replay's in ${currency}; bind it in its form once they agree` }
  }
  return { step: 'leave', why: `it holds ${String(sim.length)} SIM accounts and none is bound to ${String(login)}; bind one in its form` }
}

/** The practice account a fresh simulator journal opens with: the replay's login, broker, currency and balance. */
export function simAccountOf(snapshot: TerminalSnapshot, id: string, now: Date): Account {
  const { number, server, company, currency, balance_minor } = snapshot.account
  const at = nowIsoWithOffset(now)
  return {
    id,
    name: `Sim ${String(number)}`,
    account_type: 'SIM',
    broker: server.trim() || company.trim() || 'SIM',
    currency,
    // The played day — the clock preload is loaded in every SIM journal (`start.ts` refuses one without it).
    opened_on: localDay(now),
    initial_balance_minor: balance_minor,
    risk_pct_max_bp: null,
    rr_min_hundredths: null,
    daily_loss_max_bp: null,
    mt5_account_number: number,
    archived_at: null,
    created_at: at,
    updated_at: at,
  }
}

export class SimAccountRefused extends Error {}

/** Applies the step for the replay's login. Never in his journal; a replay that does not answer refuses the start. */
export async function ensureSimAccount(db: Db, instance: Instance, terminal: TerminalSource, now: Date, newId: () => string): Promise<string> {
  if (instance !== 'SIM') throw new SimAccountRefused('ensureSimAccount runs only in the simulator (SIM-D7)')
  const reading = await terminal.read()
  if (reading.state !== 'present') {
    throw new SimAccountRefused(`the replay at ${terminal.url ?? '(none)'} gave no account (${reading.state === 'absent' ? reading.reason : reading.detail})`)
  }
  const login = reading.snapshot.account.number
  // A twin is the mechanical player's, bound to its own login (SIM-4): never his to bind, nor to be counted as one of his.
  const twins = new Set(listTwinIds(db))
  const step = simAccountStep(listAccounts(db).filter((account) => !twins.has(account.id)), login, reading.snapshot.account.currency)
  if (step.step === 'create') {
    createAccount(db, simAccountOf(reading.snapshot, newId(), now))
    return `  account Sim ${String(login)} created, bound to the replay's login`
  }
  if (step.step === 'link') {
    updateAccount(db, step.id, { mt5_account_number: login }, nowIsoWithOffset(now))
    return `  account bound to the replay's login ${String(login)}`
  }
  return step.step === 'ready' ? `  account bound to ${String(login)}` : `  account left as it is: ${step.why}`
}
