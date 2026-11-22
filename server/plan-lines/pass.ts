import { emptiedPlanLinesText, planLinesFileName, planLinesText, planRowsOf, type PlanLinesFile } from '../../shared/plan-lines/file.ts'
import { ALL_LINES } from '../../shared/schemas/plan-chart-lines.ts'
import type { Db } from '../db/connection.ts'
import { accountBrokerDay } from '../http/account-broker-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { chartLinesOf } from '../repository/plan-chart.ts'
import type { PlanLinesFiles } from './files.ts'

/**
 * **His marked open #plans, written for «Hamrah Prep» to draw — a pass on the server's one loop** (PLAN-LINES-1, D-960).
 * There is no "a plan changed" event to hang it on: a plan stops being open in a dozen places (his withdrawal, «از دست
 * رفت», the morning sweep, the broker's closure, a fill, a delete). So every tick derives what each file should say from
 * the journal — open = `listOpenPlans`, the one definition «ثبت معامله» and the executor read — and writes it only when
 * its bytes differ from what was last written. "At once" is within one tick.
 *
 * - **One file per account and instrument**: every account bound to a login and not archived, each of its instruments —
 *   a symbol with nothing marked gets the empty envelope, so the last plan taken off leaves no line behind. The login is
 *   in the name, so two accounts never share a file.
 * - **The broker day is in the header** (`accountBrokerDay`); its turn at broker midnight changes the bytes, so the file
 *   is re-stamped with no mechanism of its own. An account whose clock was never measured has no day: nothing is
 *   written for it, and an older file goes stale on the chart by itself.
 * - **Compared with the disk, every tick**: a file is written only when what is there differs — a restart rewrites
 *   nothing, and a file cleared or overwritten by another hand is put right on the next tick.
 * - **A file no one asks for any more is emptied** (its account archived, deleted or unbound, an instrument gone).
 * - **Off in the simulator**, as the prep pass. A write that fails, a missing folder, an account with no clock: said once
 *   in the log — the strip has nothing to say about a chart line (PREP-1's S5).
 */
export interface PlanLinesPass {
  tick(now: Date): void
}

/** What every file should say now. */
export function plansFilesOf(db: Db, now: Date): { readonly files: PlanLinesFile[]; readonly noClock: string[] } {
  const files: PlanLinesFile[] = []
  const noClock: string[] = []
  for (const account of listAccounts(db)) {
    const login = account.mt5_account_number
    if (account.archived_at !== null || login === null) continue
    const brokerDay = accountBrokerDay(db, account, now)
    if (brokerDay === null) {
      noClock.push(account.name)
      continue
    }
    const marked = listOpenPlans(db, account.id).filter((plan) => plan.show_on_chart === 1)
    const lines = chartLinesOf(db, account.id) // which of each plan's lines (UX-11 item 3, D-1067) — all, with no row
    for (const instrument of listInstruments(db, account.id)) {
      const rows = marked.filter((plan) => plan.symbol === instrument.symbol).flatMap((plan) => planRowsOf(plan, instrument.price_scale, lines.get(plan.id) ?? ALL_LINES))
      files.push({ login, symbol: instrument.symbol, brokerDay, rows })
    }
  }
  return { files, noClock }
}

export function createPlanLinesPass(deps: {
  readonly db: Db
  /** Null: this journal writes no plans file — it is not his (`planLinesFolder`), or there is no Common folder. Silent. */
  readonly files: PlanLinesFiles | null
  readonly sim: boolean
  readonly report?: (line: string) => void
}): PlanLinesPass {
  const said = new Map<string, string>()
  const sink = deps.report ?? ((line: string) => { console.error(line) })
  const sayOnce = (key: string, line: string): void => {
    if (said.get(key) === line) return
    said.set(key, line)
    sink(`plan-lines: ${line}`)
  }
  /** The file made to say `text` — read from the disk each time, never from a memory of it (a folder he cleared, a file
   * another hand wrote: the next tick puts it right). A failure is said once and tried again on the next tick. */
  const put = (files: PlanLinesFiles, name: string, text: () => string | null): void => {
    try {
      const wanted = text()
      if (wanted === null || files.read(name) === wanted) return
      files.write(name, wanted)
      said.delete(name)
    } catch (cause: unknown) {
      sayOnce(name, `${name} not written — ${cause instanceof Error ? cause.message : String(cause)}; tried again on the next tick`)
    }
  }
  return {
    tick(now) {
      const files = deps.files
      if (deps.sim || files === null) return
      if (!files.ready()) {
        sayOnce('folder', 'no prep folder — «Hamrah Prep» has not run on this machine, so no plans file is written')
        return
      }
      said.delete('folder')
      const { files: wanted, noClock } = plansFilesOf(deps.db, now)
      for (const name of noClock) sayOnce(`clock:${name}`, `${name}: its broker clock was never measured — no broker day, so no plans file`)
      const names = new Set<string>()
      for (const file of wanted) {
        const name = planLinesFileName(file.login, file.symbol)
        names.add(name)
        put(files, name, () => planLinesText(file))
      }
      // A file no account and instrument asks for any more — archived, deleted, unbound, an instrument gone — is emptied,
      // its day kept, so its lines leave the chart now and not at broker midnight (`data-integrity-reviewer`).
      for (const name of files.list()) {
        if (!names.has(name)) put(files, name, () => { const text = files.read(name); return text === null ? null : emptiedPlanLinesText(text) })
      }
    },
  }
}
