import { fillConfirmationOf } from '../../shared/fill-confirms-instrument.ts'
import { firstFillFor, reuseFor, rowFillFor, type FillVerdict, type ReuseRefusal, type Unproved } from '../../shared/instrument-auto.ts'
import { closedFillsOf, LEAST_PROVING_PROFIT_MINOR, type DefinitionFigures } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { sideOfDeal, type Deal, type DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { InstrumentFill } from '../../shared/schemas/instrument-fill.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { defineInstrument, definitionRow } from '../repository/define-instrument.ts'
import { confirmFromFill, listInstruments } from '../repository/instruments.ts'
import { listServerConfirmations } from '../repository/server-confirmations.ts'
import type { TerminalSource } from './connector.ts'

/**
 * **The journal confirming an account's instruments by itself** (TERM-1 items 1–2, D-831, D-832) — the decisions are
 * `shared/instrument-auto.ts`'; this reads what they need and writes what they allow.
 *
 * One instance, three callers (scope-warden): the live guard's tick, which reads the terminal without being asked — so
 * a new login is confirmed with no trade and no press — and the day sync and the «متاتریدر» checklist, which report
 * what this call wrote so the page can say so (a toast). Every write carries its evidence: a fill, stored in the row's
 * six columns, and the reading of THIS login's terminal in its six `spec_` columns.
 *
 * - **Never fails its caller**: a throw is reported and the outcome is empty.
 * - **Writes only onto the account bound to the login the deals were read from**, and never onto an archived one.
 * - **Asks the connector nothing when nothing changed**: a signature of what decides — the rows held, the confirmations
 *   on the server, the proving deals, what was set aside — is memoised per account before any specification is read.
 * - **Idempotent**: `defineInstrument` and `confirmFromFill` refuse a second write, so two callers at once write once.
 * - **«با معاملهٔ بعدی دوباره بسنجم؟»** (owner's plan-mode ruling): a deal set aside is not asked about again in this
 *   process, and is still judged — it leaves the question, never the evidence (D-832). Kept in memory only.
 * - **`snapshot` is the whole history**: every caller hands `historyWindowFor`'s read, never a day's (S1).
 */
export interface AutoConfirmed { readonly symbol: string; readonly ticket: string; readonly from_login: number; readonly how: 'server' | 'fill' }
export interface AutoQuestion extends Unproved { readonly symbol: string }
/** `work`: his journal's, offered to the simulator's at its start (UX-7 item 9, D-841) — `server` is another login of this server. */
export interface AutoRefused { readonly symbol: string; readonly from_login: number; readonly reason: ReuseRefusal; readonly source: 'server' | 'work' }
export interface AutoOutcome {
  /** What THIS call wrote — empty when another caller already had. */
  readonly confirmed: readonly AutoConfirmed[]
  readonly questions: readonly AutoQuestion[]
  /** Another login's confirmation on this server — or his journal's, in the simulator — that was not taken, and why. */
  readonly refused: readonly AutoRefused[]
}
export const NO_OUTCOME: AutoOutcome = { confirmed: [], questions: [], refused: [] }

export interface InstrumentAuto {
  /**
   * `snapshot` must be the account's WHOLE history (`historyWindowFor`), not a day's: what is judged is every closed
   * fill in it, and a contradiction outside a narrow window would not be seen (`data-integrity-reviewer`, S1).
   */
  look(input: { readonly account: Account; readonly snapshot: { readonly account: DealsSnapshot['account']; readonly deals: readonly Deal[] }; readonly now: Date; readonly signal?: AbortSignal }): Promise<AutoOutcome>
  /** «بله» on the one question: that deal is not asked about again. It stays evidence — the next proving deal must still prove. */
  setAside(accountId: string, ticket: string): void
  /**
   * The simulator's start (D-841): his journal's definition it did not take, said by `look` while the symbol is still
   * undefined there. In memory, as `setAside` is: the next start judges again.
   */
  noteRefused(accountId: string, refusal: AutoRefused): void
}

export function createInstrumentAuto(deps: { readonly db: Db; readonly terminal: Pick<TerminalSource, 'readSpecification'>; readonly report?: (cause: unknown) => void }): InstrumentAuto {
  const aside = new Set<string>()
  const memo = new Map<string, { readonly signature: string; readonly outcome: AutoOutcome }>()
  /** Account → symbol → his journal's definition the simulator did not take (D-841), said until the symbol is defined. */
  const noted = new Map<string, Map<string, AutoRefused>>()

  async function look(input: Parameters<InstrumentAuto['look']>[0]): Promise<AutoOutcome> {
    const outcome = await judge(input)
    const mine = noted.get(input.account.id)
    if (mine === undefined || mine.size === 0) return outcome
    const held = new Set(listInstruments(deps.db, input.account.id).map((row) => row.symbol))
    const said = new Set(outcome.refused.map((refusal) => refusal.symbol))
    const extra = [...mine.values()].filter((refusal) => !held.has(refusal.symbol) && !said.has(refusal.symbol))
    return extra.length === 0 ? outcome : { ...outcome, refused: [...outcome.refused, ...extra] }
  }

  async function judge({ account, snapshot, now, signal }: Parameters<InstrumentAuto['look']>[0]): Promise<AutoOutcome> {
    const login = snapshot.account.number
    const server = snapshot.account.server
    if (account.mt5_account_number !== login || account.archived_at !== null) return NO_OUTCOME
    try {
      const held = new Map(listInstruments(deps.db, account.id).map((row) => [row.symbol, row]))
      const sources = new Map<string, Instrument[]>()
      for (const row of listServerConfirmations(deps.db, server, account.id)) sources.set(row.symbol, [...(sources.get(row.symbol) ?? []), row])
      const proving = snapshot.deals.filter((deal) => sideOfDeal(deal.entry) === 'closing' && Math.abs(deal.profit_minor) >= LEAST_PROVING_PROFIT_MINOR)
      const setAside = new Set([...aside].filter((key) => key.startsWith(`${account.id}|`)).map((key) => key.slice(account.id.length + 1)))
      // Every deal of the read, both legs: a read that holds a position's opening and one that does not judge differently.
      const signature = JSON.stringify([login, server, [...held.values()].map((row) => [row.symbol, row.value_source, row.updated_at]),
        [...sources.values()].flat().map((row) => [row.account_id, row.symbol, row.updated_at]), snapshot.deals.map((deal) => deal.ticket), [...setAside]])
      const before = memo.get(account.id)
      if (before?.signature === signature) return { ...before.outcome, confirmed: [] }

      const at = nowIsoWithOffset(now)
      // All of this login's closed fills of the symbol at that scale — a deal set aside included: it leaves the question, not the evidence (D-832).
      const fillsOf = (symbol: string, scale: number) => closedFillsOf(snapshot.deals.filter((deal) => deal.price_scale === scale), symbol, login)
      const specOf = async (symbol: string): Promise<BrokerSpec | null> => {
        const reading = await deps.terminal.readSpecification(symbol, signal)
        if (reading.state !== 'present') return null
        const { spec } = reading // the answer must be about this symbol, this login and this server (D-264)
        return spec.symbol === symbol && spec.account_login === login && spec.server === server ? spec : null
      }
      const confirmed: AutoConfirmed[] = []
      const questions: AutoQuestion[] = []
      const refused: AutoRefused[] = []
      let complete = true

      // Item 1: what another login of this server proved, for a symbol this account does not define yet.
      for (const [symbol, rows] of sources) {
        if (held.has(symbol)) continue
        const spec = await specOf(symbol)
        if (spec === null) { complete = false; continue }
        const reuse = reuseFor(spec, rows, fillsOf(symbol, spec.price_scale))
        const fromLogin = rows[0]?.fill_login ?? login
        if (!reuse.ok) { refused.push({ symbol, from_login: fromLogin, reason: reuse.reason, source: 'server' }); continue }
        const written = defineInstrument(deps.db, definitionRow(account.id, symbol, reuse.figures, reuse.fill, spec, at))
        if (written.ok) confirmed.push({ symbol, ticket: reuse.fill.ticket, from_login: reuse.fill.login, how: reuse.fill.login === login ? 'fill' : 'server' })
        held.set(symbol, written.instrument)
      }

      // Item 2: the first proving deal of this login, for a symbol it traded and no fill has proved yet.
      const settle = (symbol: string, verdict: FillVerdict, write: (figures: DefinitionFigures, fill: InstrumentFill) => boolean): void => {
        if (verdict.act === 'ask') questions.push({ symbol, ...verdict.unproved })
        if (verdict.act === 'confirm' && write(verdict.figures, verdict.fill)) confirmed.push({ symbol, ticket: verdict.fill.ticket, from_login: verdict.fill.login, how: verdict.fill.login === login ? 'fill' : 'server' })
      }
      // The proofs this server's other logins hold at the reading's digits and contract size are evidence here too (D-831):
      // judged beside his own, never dropped once they disagree — that would let his deal decide by elimination (S1).
      const serverFills = (symbol: string, at: { readonly price_scale: number; readonly contract: number | null }): InstrumentFill[] => (sources.get(symbol) ?? [])
        .filter((row) => at.contract !== null && row.price_scale === at.price_scale && row.spec_contract_value_per_unit_minor === at.contract)
        .flatMap((row) => { const fill = fillConfirmationOf(row); return fill === null ? [] : [fill] })
      for (const symbol of new Set(proving.map((deal) => deal.symbol))) {
        const standing = held.get(symbol)
        if (standing !== undefined) {
          // A held row is judged beside the server's proofs too, when its own reading names the contract size to match (third review, note 1).
          const proofs = serverFills(symbol, { price_scale: standing.price_scale, contract: standing.spec_contract_value_per_unit_minor })
          settle(symbol, rowFillFor(standing, [...fillsOf(symbol, standing.price_scale), ...proofs], setAside), (_, fill) => confirmFromFill(deps.db, account.id, symbol, fill, at).ok)
          continue
        }
        const spec = await specOf(symbol)
        if (spec === null) { complete = false; continue }
        settle(symbol, firstFillFor(spec, [...fillsOf(symbol, spec.price_scale), ...serverFills(symbol, { price_scale: spec.price_scale, contract: spec.contract_value_per_unit_minor })], setAside), (figures, fill) => defineInstrument(deps.db, definitionRow(account.id, symbol, figures, fill, spec, at)).ok)
      }

      const outcome: AutoOutcome = { confirmed, questions, refused }
      // A specification that could not be read is asked again next time; anything else is settled until it changes.
      if (complete) memo.set(account.id, { signature: confirmed.length > 0 ? '' : signature, outcome })
      return outcome
    } catch (cause: unknown) {
      ;(deps.report ?? console.error)(cause)
      return NO_OUTCOME
    }
  }

  return {
    look,
    setAside(accountId, ticket) {
      aside.add(`${accountId}|${ticket}`)
    },
    noteRefused(accountId, refusal) {
      noted.set(accountId, new Map([...(noted.get(accountId) ?? []), [refusal.symbol, refusal]]))
    },
  }
}
