import { describe, expect, it } from 'vitest'

import type { ChecklistAnswer } from '../../../../server/http/terminal-checklist.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { TerminalSnapshot } from '../../../../shared/schemas/terminal.ts'
import type { ExecutorAccountView } from '../../plan-executor/api.ts'
import { checklistRows, type CheckRow } from './rows.ts'

/**
 * **Each row of «آیا همه‌چیز وصل است؟», in each of its states** (TERM-1 item 3, D-833) — his live day of 2026-10-30:
 * Alpari-MT5-Demo 53238766 on «Alpari-25K-FeneFX-2step», XAUUSD confirmed by 53196379's trade, both EAs attached.
 */
const NOW_MS = Date.parse('2026-10-30T16:49:00+03:30')
const NOW_UNIX = NOW_MS / 1000
const SNAPSHOT: TerminalSnapshot = {
  terminal: { name: 'MetaTrader 5', build: 6182, connected: true },
  account: { number: 53_238_766, company: 'Alpari', server: 'Alpari-MT5-Demo', currency: 'USD', trade_mode: 'DEMO', balance_minor: 2_500_120 },
  orders: [], positions: [],
}
const ACCOUNT = { id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', name: 'Alpari-25K-FeneFX-2step', currency: 'USD', mt5_account_number: 53_238_766 }
const GOLD = {
  symbol: 'XAUUSD', value_source: 'MANUAL', fill_login: 53_196_379, fill_ticket: 'POSITION:385735537',
} as unknown as Instrument
const answer = (over: Partial<ChecklistAnswer> = {}): ChecklistAnswer => ({
  connector_url: 'http://127.0.0.1:18813', reading: { state: 'present', snapshot: SNAPSHOT }, bound: ACCOUNT, asked: ACCOUNT,
  recorder: { state: 'answering', seen_unix: NOW_UNIX - 4 }, instruments: [GOLD], work_copies: [], auto: { confirmed: [], questions: [], refused: [] }, proving_minor: 100, ...over,
})
const EXECUTOR: ExecutorAccountView = {
  executor_enabled: 1, login: 53_238_766, token: { set: true, last4: 'k9Qz' },
  heartbeat: { login: 53_238_766, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 7_192, version: '1.02', age_ms: 3_000 },
}
const row = (rows: CheckRow[], key: string) => rows.find((one) => one.key === key)

describe('the checklist on his live day', () => {
  it('is all ✓, one row per thing, in order', () => {
    const rows = checklistRows(answer(), EXECUTOR, NOW_MS)
    expect(rows.map((one) => [one.key, one.mark])).toEqual([
      ['account', 'pass'], ['algo', 'pass'], ['recorder', 'pass'], ['executor', 'pass'], ['instrument:XAUUSD', 'pass'], ['positions', 'pass'],
    ])
    expect(row(rows, 'instrument:XAUUSD')?.say).toEqual({ row: 'instrument', is: 'confirmed', symbol: 'XAUUSD', login: 53_196_379, ticket: 'POSITION:385735537', reused: true, fromWork: false })
    expect(row(rows, 'recorder')?.say).toEqual({ row: 'recorder', is: 'answering', seconds: 4 })
  })
})

describe('the account row', () => {
  it('says MetaTrader was not read, and nothing else', () => {
    expect(checklistRows(answer({ reading: { state: 'absent', reason: 'connector' } }), EXECUTOR, NOW_MS)).toEqual([{ key: 'account', mark: 'shut', say: { row: 'account', is: 'unread' }, action: { to: 'none' } }])
  })

  it('names a login linked to no journal account, and sends him to link it', () => {
    expect(checklistRows(answer({ bound: null }), EXECUTOR, NOW_MS)).toEqual([{
      key: 'account', mark: 'shut', say: { row: 'account', is: 'unbound', login: 53_238_766 }, action: { to: 'settings', category: 'account', accountId: ACCOUNT.id },
    }])
  })

  it('names the other account when the terminal is not on the one the page was opened for', () => {
    expect(row(checklistRows(answer({ asked: { ...ACCOUNT, id: 'b0b0b0b0-0000-4000-8000-00000000000b', name: 'FeneFx-96440-10K' } }), EXECUTOR, NOW_MS), 'account'))
      .toMatchObject({ mark: 'shut', say: { is: 'other', login: 53_238_766, bound: 'Alpari-25K-FeneFX-2step', asked: 'FeneFx-96440-10K' } })
  })

  it('warns of a currency the journal account does not share', () => {
    expect(row(checklistRows(answer({ bound: { ...ACCOUNT, currency: 'EUR' } }), EXECUTOR, NOW_MS), 'account')).toMatchObject({ mark: 'warn', say: { is: 'currency', terminal: 'USD', journal: 'EUR' } })
  })
})

describe('the EA rows', () => {
  const beat = (over: object) => ({ ...EXECUTOR, heartbeat: { ...EXECUTOR.heartbeat, ...over } }) as ExecutorAccountView

  it('reads «Algo Trading» off: Ctrl+E is in the words', () => {
    expect(row(checklistRows(answer(), beat({ trade_allowed: false }), NOW_MS), 'algo')).toMatchObject({ mark: 'shut', say: { is: 'off' } })
  })

  it('cannot tell «Algo Trading» with no executor answering', () => {
    expect(row(checklistRows(answer(), beat({ age_ms: 60_000 }), NOW_MS), 'algo')).toMatchObject({ mark: 'warn', say: { is: 'unknown' } })
  })

  it('says the executor stale, never seen, or with no token — the last with the way to set one', () => {
    expect(row(checklistRows(answer(), beat({ age_ms: 60_000 }), NOW_MS), 'executor')).toMatchObject({ mark: 'warn', say: { is: 'stale', seconds: 60 } })
    expect(row(checklistRows(answer(), { ...EXECUTOR, heartbeat: null }, NOW_MS), 'executor')).toMatchObject({ mark: 'warn', say: { is: 'never' } })
    expect(row(checklistRows(answer(), { ...EXECUTOR, token: { set: false } }, NOW_MS), 'executor'))
      .toMatchObject({ mark: 'shut', say: { is: 'no-token' }, action: { to: 'settings', category: 'connections', accountId: ACCOUNT.id } })
  })

  it('says the recorder silent, or never seen', () => {
    expect(row(checklistRows(answer({ recorder: { state: 'silent', seen_unix: NOW_UNIX - 600 } }), EXECUTOR, NOW_MS), 'recorder')).toMatchObject({ mark: 'warn', say: { is: 'silent', seconds: 600 } })
    expect(row(checklistRows(answer({ recorder: { state: 'never', seen_unix: null } }), EXECUTOR, NOW_MS), 'recorder')).toMatchObject({ mark: 'warn', say: { is: 'never' } })
  })
})

describe('the instrument rows', () => {
  it('say what will confirm the first one when the account has none — usually by itself', () => {
    expect(row(checklistRows(answer({ instruments: [] }), EXECUTOR, NOW_MS), 'instrument:')).toEqual({ key: 'instrument:', mark: 'warn', say: { row: 'instrument', is: 'waiting', symbol: null, refused: null }, action: { to: 'none' } })
  })

  it('ask the one question, with «بله» to set the deal aside', () => {
    const question = { symbol: 'XAUUSD', ticket: 'POSITION:395300000', predicted_minor: [13, 125], paid_minor: 300 }
    expect(row(checklistRows(answer({ instruments: [], auto: { confirmed: [], questions: [question], refused: [] } }), EXECUTOR, NOW_MS), 'instrument:XAUUSD'))
      .toEqual({ key: 'instrument:XAUUSD', mark: 'shut', say: { row: 'instrument', is: 'question', question }, action: { to: 'set-aside', accountId: ACCOUNT.id, ticket: 'POSITION:395300000' } })
  })

  it('wait on a traded symbol not yet defined, naming why another login’s proof was not taken', () => {
    const refusal = { symbol: 'US30', from_login: 53_196_379, reason: 'digits' as const, source: 'server' as const }
    const position = { ticket: 'POSITION:1', symbol: 'US30', direction: 'LONG', volume_lots_hundredths: 1, price_scale: 10, entry_scaled: 1, stop_scaled: null, target_scaled: null, profit_minor: 0, swap_minor: 0, opened_broker_time_unix: 1 }
    const rows = checklistRows(answer({ reading: { state: 'present', snapshot: { ...SNAPSHOT, positions: [position] } as TerminalSnapshot }, auto: { confirmed: [], questions: [], refused: [refusal] } }), EXECUTOR, NOW_MS)
    expect(row(rows, 'instrument:US30')).toMatchObject({ mark: 'warn', say: { is: 'waiting', symbol: 'US30', refused: refusal } })
    expect(row(rows, 'positions')?.say).toEqual({ row: 'positions', positions: 1, orders: 0 })
  })

  it('call a row MetaTrader’s own agreeing specification confirmed «تأییدشده» too', () => {
    expect(row(checklistRows(answer({ instruments: [{ ...GOLD, value_source: 'MT5' }] }), EXECUTOR, NOW_MS), 'instrument:XAUUSD')).toMatchObject({ mark: 'pass', say: { is: 'by-terminal' } })
  })

  it('say «از ژورنال کار» on a row his journal handed the simulator, and only there (UX-7 item 9, D-842)', () => {
    expect(row(checklistRows(answer({ work_copies: ['XAUUSD'] }), EXECUTOR, NOW_MS), 'instrument:XAUUSD')).toMatchObject({ mark: 'pass', say: { is: 'confirmed', fromWork: true } })
    expect(row(checklistRows(answer({ work_copies: ['US30'] }), EXECUTOR, NOW_MS), 'instrument:XAUUSD')).toMatchObject({ say: { fromWork: false } })
  })

  it('keep why his journal’s definition was not taken in the simulator, with its source', () => {
    const refusal = { symbol: 'XAUUSD', from_login: 53_196_379, reason: 'contract' as const, source: 'work' as const }
    expect(row(checklistRows(answer({ instruments: [], auto: { confirmed: [], questions: [], refused: [refusal] } }), EXECUTOR, NOW_MS), 'instrument:XAUUSD'))
      .toMatchObject({ mark: 'warn', say: { is: 'waiting', symbol: 'XAUUSD', refused: refusal } })
  })
})
