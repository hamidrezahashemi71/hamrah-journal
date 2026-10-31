import { HEARTBEAT_FRESH_MS } from '../../../../shared/executor/send-gates.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { AutoQuestion, AutoRefused } from '../../../../server/terminal/instrument-auto.ts'
import type { ChecklistAnswer } from '../../../../server/http/terminal-checklist.ts'
import type { GateMark } from '../../sizing/GateLine.tsx'
import type { ExecutorAccountView } from '../../plan-executor/api.ts'

/**
 * **«آیا همه‌چیز وصل است؟» as rows** (TERM-1 item 3, D-833) — pure: the checklist's read and the executor's in, one
 * row per thing out, each with its ✓ / ⚠ / ✖, what to say, and ONE action. The words are the page's (`Checklist.tsx`).
 *
 * Instrument specifications are per ACCOUNT, not global (0027, D-481): a new login defines nothing until it is
 * confirmed — by another login of its server, or by its own first proving trade (items 1–2), usually by itself.
 */
export type CheckAction =
  | { readonly to: 'settings'; readonly category: 'account' | 'connections'; readonly accountId: string | null }
  | { readonly to: 'set-aside'; readonly accountId: string; readonly ticket: string }
  /** No press can do it: what to do is in MetaTrader, and the row's own words say what. */
  | { readonly to: 'none' }

export type CheckSay =
  | { readonly row: 'account'; readonly is: 'unread' }
  | { readonly row: 'account'; readonly is: 'unbound'; readonly login: number }
  | { readonly row: 'account'; readonly is: 'other'; readonly login: number; readonly bound: string; readonly asked: string }
  | { readonly row: 'account'; readonly is: 'currency'; readonly terminal: string; readonly journal: string }
  | { readonly row: 'account'; readonly is: 'ok'; readonly login: number; readonly server: string; readonly currency: string; readonly name: string }
  | { readonly row: 'algo'; readonly is: 'on' | 'off' | 'unknown' }
  | { readonly row: 'recorder'; readonly is: 'answering' | 'silent'; readonly seconds: number }
  | { readonly row: 'recorder'; readonly is: 'never' | 'unknown' }
  | { readonly row: 'executor'; readonly is: 'ok'; readonly version: string; readonly mode: string }
  | { readonly row: 'executor'; readonly is: 'stale'; readonly seconds: number }
  | { readonly row: 'executor'; readonly is: 'never' | 'no-token' | 'unknown' }
  | { readonly row: 'instrument'; readonly is: 'confirmed'; readonly symbol: string; readonly login: number; readonly ticket: string; readonly reused: boolean; readonly fromWork: boolean }
  | { readonly row: 'instrument'; readonly is: 'by-terminal'; readonly symbol: string }
  | { readonly row: 'instrument'; readonly is: 'waiting'; readonly symbol: string | null; readonly refused: AutoRefused | null }
  | { readonly row: 'instrument'; readonly is: 'question'; readonly question: AutoQuestion }
  | { readonly row: 'positions'; readonly positions: number; readonly orders: number }

export interface CheckRow {
  /** What the e2e specs and the root-cause button find the row by: `account`, `instrument:XAUUSD`, … */
  readonly key: string
  readonly mark: GateMark
  readonly say: CheckSay
  readonly action: CheckAction
}

const NONE: CheckAction = { to: 'none' }

export function checklistRows(answer: ChecklistAnswer, executor: ExecutorAccountView | null, nowMs: number): CheckRow[] {
  const { reading, bound } = answer
  // Its action is the page's own «خواندن دوباره», beside the title: a second button of that name would be one too many.
  if (reading.state !== 'present') return [{ key: 'account', mark: 'shut', say: { row: 'account', is: 'unread' }, action: NONE }]
  const terminal = reading.snapshot.account
  const rows: CheckRow[] = [accountRow(answer, terminal)]
  if (bound === null) return rows
  rows.push(algoRow(executor), recorderRow(answer, nowMs), executorRow(executor, bound.id))
  rows.push(...instrumentRows(answer, bound.mt5_account_number ?? terminal.number, bound.id))
  rows.push({ key: 'positions', mark: 'pass', say: { row: 'positions', positions: reading.snapshot.positions.length, orders: reading.snapshot.orders.length }, action: NONE })
  return rows
}

function accountRow(answer: ChecklistAnswer, terminal: { readonly number: number; readonly server: string; readonly currency: string }): CheckRow {
  const { bound, asked } = answer
  if (bound === null) return { key: 'account', mark: 'shut', say: { row: 'account', is: 'unbound', login: terminal.number }, action: { to: 'settings', category: 'account', accountId: asked?.id ?? null } }
  if (asked !== null && asked.id !== bound.id) {
    return { key: 'account', mark: 'shut', say: { row: 'account', is: 'other', login: terminal.number, bound: bound.name, asked: asked.name }, action: NONE }
  }
  if (bound.currency !== terminal.currency) {
    return { key: 'account', mark: 'warn', say: { row: 'account', is: 'currency', terminal: terminal.currency, journal: bound.currency }, action: { to: 'settings', category: 'account', accountId: bound.id } }
  }
  return { key: 'account', mark: 'pass', say: { row: 'account', is: 'ok', login: terminal.number, server: terminal.server, currency: terminal.currency, name: bound.name }, action: NONE }
}

const fresh = (executor: ExecutorAccountView | null): executor is ExecutorAccountView & { heartbeat: NonNullable<ExecutorAccountView['heartbeat']> } =>
  executor?.heartbeat !== null && executor?.heartbeat !== undefined && executor.heartbeat.age_ms <= HEARTBEAT_FRESH_MS

/** MetaTrader's «Algo Trading» button, as the executor EA reads it; with no EA answering, nobody can tell. */
function algoRow(executor: ExecutorAccountView | null): CheckRow {
  if (!fresh(executor) || executor.heartbeat.trade_allowed === null) return { key: 'algo', mark: 'warn', say: { row: 'algo', is: 'unknown' }, action: NONE }
  return executor.heartbeat.trade_allowed
    ? { key: 'algo', mark: 'pass', say: { row: 'algo', is: 'on' }, action: NONE }
    : { key: 'algo', mark: 'shut', say: { row: 'algo', is: 'off' }, action: NONE }
}

function recorderRow(answer: ChecklistAnswer, nowMs: number): CheckRow {
  const beat = answer.recorder
  if (beat === null || beat.state === 'unknown') return { key: 'recorder', mark: 'warn', say: { row: 'recorder', is: 'unknown' }, action: NONE }
  if (beat.state === 'never' || beat.seen_unix === null) return { key: 'recorder', mark: 'warn', say: { row: 'recorder', is: 'never' }, action: NONE }
  const seconds = Math.max(0, Math.round(nowMs / 1000 - beat.seen_unix))
  return { key: 'recorder', mark: beat.state === 'answering' ? 'pass' : 'warn', say: { row: 'recorder', is: beat.state, seconds }, action: NONE }
}

function executorRow(executor: ExecutorAccountView | null, accountId: string): CheckRow {
  const settings: CheckAction = { to: 'settings', category: 'connections', accountId }
  if (executor === null) return { key: 'executor', mark: 'warn', say: { row: 'executor', is: 'unknown' }, action: NONE }
  if (!executor.token.set) return { key: 'executor', mark: 'shut', say: { row: 'executor', is: 'no-token' }, action: settings }
  if (executor.heartbeat === null) return { key: 'executor', mark: 'warn', say: { row: 'executor', is: 'never' }, action: NONE }
  if (!fresh(executor)) return { key: 'executor', mark: 'warn', say: { row: 'executor', is: 'stale', seconds: Math.round(executor.heartbeat.age_ms / 1000) }, action: NONE }
  return { key: 'executor', mark: 'pass', say: { row: 'executor', is: 'ok', version: executor.heartbeat.version, mode: executor.heartbeat.mode }, action: NONE }
}

/**
 * One row per symbol: what the account defines, what a proving deal asks about, and what the terminal trades that the
 * account does not define yet. With none of these, one row says what will confirm the first one — usually by itself.
 */
function instrumentRows(answer: ChecklistAnswer, login: number, accountId: string): CheckRow[] {
  const questions = new Map(answer.auto.questions.map((question) => [question.symbol, question]))
  const refused = new Map(answer.auto.refused.map((refusal) => [refusal.symbol, refusal]))
  const held = new Map<string, Instrument>(answer.instruments.map((row) => [row.symbol, row]))
  const traded = answer.reading.state === 'present' ? [...answer.reading.snapshot.positions, ...answer.reading.snapshot.orders].map((one) => one.symbol) : []
  const symbols = [...new Set([...held.keys(), ...questions.keys(), ...refused.keys(), ...traded])].sort()
  if (symbols.length === 0) return [{ key: 'instrument:', mark: 'warn', say: { row: 'instrument', is: 'waiting', symbol: null, refused: null }, action: NONE }]
  return symbols.map((symbol): CheckRow => {
    const key = `instrument:${symbol}`
    const question = questions.get(symbol)
    if (question !== undefined) return { key, mark: 'shut', say: { row: 'instrument', is: 'question', question }, action: { to: 'set-aside', accountId, ticket: question.ticket } }
    const row = held.get(symbol)
    if (row?.value_source === 'MANUAL' && row.fill_login !== null && row.fill_ticket !== null) {
      return { key, mark: 'pass', say: { row: 'instrument', is: 'confirmed', symbol, login: row.fill_login, ticket: row.fill_ticket, reused: row.fill_login !== login, fromWork: answer.work_copies.includes(symbol) }, action: NONE }
    }
    if (row?.value_source === 'MT5') return { key, mark: 'pass', say: { row: 'instrument', is: 'by-terminal', symbol }, action: NONE }
    return { key, mark: 'warn', say: { row: 'instrument', is: 'waiting', symbol, refused: refused.get(symbol) ?? null }, action: NONE }
  })
}
