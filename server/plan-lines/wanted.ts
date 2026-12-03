import { settingsFileName, settingsText } from '../../shared/chart-indicator/settings-file.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { levelsFileName, levelsText } from '../../shared/chart-levels/file.ts'
import { planLinesFileName, planLinesText, planRowsOf, type PlanLineRow } from '../../shared/plan-lines/file.ts'
import { levelLineRowsOf, orderInMetaTraderOf } from '../../shared/plan-lines/level-lines.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { ALL_LINES } from '../../shared/schemas/plan-chart-lines.ts'
import { isOpenTrade } from '../../shared/trade-open.ts'
import type { Db } from '../db/connection.ts'
import { accountBrokerDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listLevelsOnFile } from '../repository/chart-levels.ts'
import { listOrdersOfPlans } from '../repository/executor-orders.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listLevelLinePlans, listTradesFromPlans } from '../repository/level-line-plans.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { chartLinesOf } from '../repository/plan-chart.ts'
import { listSettlingCards } from '../repository/settling-cards.ts'
import { isTwin } from '../repository/sim-players.ts'

/**
 * **What every one of the journal's files in the prep folder should say now** (PLAN-LINES-1, D-960; CHART-1, D-1128) —
 * derived from the journal on each tick, never remembered, so a file is right after any change of any kind.
 *
 * - **Whose**: every account bound to a login and not archived — its login is in each name, so two accounts never share
 *   a file. Never the simulator's player's mechanical account.
 * - **`plans_<login>_<SYMBOL>.csv`** per instrument: his marked open plans' E/S/T rows (`listOpenPlans`, his switches),
 *   then the C and I rows of every live plan he switched them on for, by `level-lines.ts`'s one definition.
 * - **`levels_<login>_<SYMBOL>.csv`** per instrument: his levels of the account's day, and his kept ones of any day, not
 *   removed — in his order (the reviewer's note 5: a kept level is read whatever its day).
 * - **`settings_<login>.csv`** per login: his overrides of the indicator's display inputs (none until the store, session 2).
 * - **The day is the account's broker day** (`accountBrokerDay`): with no measured clock, no plans or levels file —
 *   said once — while its settings file, which names no day, is still written.
 * - **A paused or stopped day changes nothing here** (PAUSE-1): the files are a display, never a gate.
 * - **One file's trouble is that file's alone** (data-integrity-reviewer's finding 1 on the diff): each file is named here
 *   and built by the write's own guard (`build`), so a row that will not read takes down only its file — kept as it was
 *   and tried again on the next tick — never every file of every account, which at broker midnight would take his lines off.
 */
export interface WantedFile {
  readonly name: string
  /** Its text, and what was left out of it (said once in the log) — read when the file is written, under its guard. */
  build(): { readonly text: string; readonly skipped: readonly string[] }
}

export interface Wanted {
  readonly files: readonly WantedFile[]
  /** Accounts bound to a login whose clock was never measured: no day, so no plans or levels file. */
  readonly noClock: readonly string[]
  /** Accounts whose files could not even be named this tick (a read that threw): nothing is emptied while any is. */
  readonly failed: readonly { readonly name: string; readonly cause: unknown }[]
}

/** A read made once, when first asked for — inside the guard of the first file that needs it, again in the next if it threw. */
function once<T>(read: () => T): () => T {
  let held: { readonly value: T } | null = null
  return () => (held ??= { value: read() }).value
}

/** **Whose files these are**: an account bound to a login, not archived, and never the simulator's mechanical one. */
export function writesFilesFor(db: Db, account: Account): account is Account & { mt5_account_number: number } {
  return account.archived_at === null && account.mt5_account_number !== null && !isTwin(db, account.id)
}

/** The C and I rows of an account's live plans, by symbol (the plan's §2.2). */
function levelLineRowsBySymbol(db: Db, accountId: string, login: number, now: Date, scaleOf: (symbol: string) => number | undefined): Map<string, PlanLineRow[]> {
  const plans = listLevelLinePlans(db, accountId)
  const ids = plans.map((plan) => plan.id)
  const orders = listOrdersOfPlans(db, ids)
  const trades = listTradesFromPlans(db, accountId, ids)
  const settling = listSettlingCards(db, accountId, trades.map((trade) => trade.id))
  const bySymbol = new Map<string, PlanLineRow[]>()
  for (const plan of plans) {
    const scale = plan.symbol === null ? undefined : scaleOf(plan.symbol)
    if (plan.symbol === null || scale === undefined) continue
    // The plan's own orders on the account's login now — never one sent under a login the account was bound to before (D-1103).
    const order = orderInMetaTraderOf(orders.filter((row) => row.plan_card_id === plan.id && row.account_id === accountId && row.login === login), now.getTime())
    const open = trades.some((trade) => trade.from_plan_card_id === plan.id && isOpenTrade(trade, settling.filter((close) => close.settles_card_id === trade.id)))
    const rows = levelLineRowsOf(plan, order, open, scale)
    if (rows.length > 0) bySymbol.set(plan.symbol, [...(bySymbol.get(plan.symbol) ?? []), ...rows])
  }
  return bySymbol
}

/** One account's files: its settings file always; its plans and levels files only with a measured clock (`clock`). */
export function accountFilesOf(
  db: Db, account: Account & { mt5_account_number: number }, now: Date, overrides: Readonly<Record<string, string>>,
): { readonly files: readonly WantedFile[]; readonly clock: boolean } {
  const login = account.mt5_account_number
  const files: WantedFile[] = [{
    name: settingsFileName(login),
    build: () => { const settings = settingsText({ login, values: overrides }); return { text: settings.text, skipped: settings.skipped.map((key) => `setting ${key}`) } },
  }]
  const brokerDay = accountBrokerDay(db, account, now)
  if (brokerDay === null) return { files, clock: false }
  const instruments = listInstruments(db, account.id)
  const marked = once(() => listOpenPlans(db, account.id).filter((plan) => plan.show_on_chart === 1))
  const lines = once(() => chartLinesOf(db, account.id)) // which of each plan's lines (UX-11 item 3, D-1067) — all, with no row
  const levelLines = once(() => levelLineRowsBySymbol(db, account.id, login, now, (symbol) => definitionFor(instruments, symbol)?.price_scale))
  for (const { symbol, price_scale: priceScale } of instruments) {
    files.push({
      name: planLinesFileName(login, symbol),
      build: () => {
        const rows = [
          ...marked().filter((plan) => plan.symbol === symbol).flatMap((plan) => planRowsOf(plan, priceScale, lines().get(plan.id) ?? ALL_LINES)),
          ...(levelLines().get(symbol) ?? []),
        ]
        return { text: planLinesText({ login, symbol, brokerDay, rows }), skipped: [] }
      },
    }, {
      name: levelsFileName(login, symbol),
      build: () => {
        const levels = levelsText({ login, symbol, brokerDay, priceScale, rows: listLevelsOnFile(db, account.id, symbol, brokerDay) })
        return { text: levels.text, skipped: levels.skipped.map((level) => `level ${level.id} (${level.why})`) }
      },
    })
  }
  return { files, clock: true }
}

/** Every file the journal should hold in the prep folder now. */
export function journalFilesOf(db: Db, now: Date, overrides: Readonly<Record<string, string>>): Wanted {
  const files: WantedFile[] = []
  const noClock: string[] = []
  const failed: { name: string; cause: unknown }[] = []
  for (const account of listAccounts(db)) {
    if (!writesFilesFor(db, account)) continue
    try {
      const own = accountFilesOf(db, account, now, overrides)
      files.push(...own.files)
      if (!own.clock) noClock.push(account.name)
    } catch (cause: unknown) {
      failed.push({ name: account.name, cause })
    }
  }
  return { files, noClock, failed }
}
