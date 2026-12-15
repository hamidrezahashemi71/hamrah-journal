import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { BrokerQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import { SCAN_CONSENT_VERSION } from '../../shared/scan/consent.ts'
import type { Db } from '../db/connection.ts'
import type { LastSnapshot } from '../live/last-positions.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { setScanSwitch } from '../repository/scan-accounts.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import type { QuoteReading, QuoteSource } from '../terminal/quote-source.ts'
import { makeAccount, makeCardOfKind } from './fixtures.ts'

/**
 * **One look of the market snapshot, staged** (SCAN-1 commit 4, D-1194) — the scan module's integration tests share it:
 * an account bound to a login with a measured clock, a #plan naming the day's symbol, the switch turned on for a temporary
 * export folder OUTSIDE the test's data root, the guard's watching status and its last `/live` answer, and stub sources
 * that answer as the connector does — each read recorded, so a test can say what was read and in what order.
 *
 * Wednesday 2026-12-09, 13:42:05 Tehran = 12:12:05 broker (offset +120), as the plan's §4.6.
 */
export const LOGIN = 53_270_668
export const SERVER = 'Alpari-MT5'
export const OFFSET = 120
export const DAY = '2026-12-09'
export const NOW_MS = Date.parse('2026-12-09T13:42:05+03:30')

/** The broker's wall clock of an instant, as MetaTrader encodes it: seconds read as UTC. */
export const brokerOf = (ms: number): number => Math.floor(ms / 1000) + OFFSET * 60
const brokerSeconds = (stamp: string): number => Date.parse(`${stamp.replace(' ', 'T')}Z`) / 1000

/** A temporary export root of its own — never inside the test's data root, never `journal-exports`. */
export function makeExportRoot(): { readonly root: string; readonly folder: string; readonly cleanup: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-scan-export-'))
  return { root, folder: path.join(root, 'scan'), cleanup: () => { fs.rmSync(root, { recursive: true, force: true }) } }
}

export function seedScanAccount(db: Db, overrides: Partial<Account> = {}, login: number = LOGIN): Account {
  const account = createAccount(db, makeAccount({ name: 'Alpari-Demo', broker: 'Alpari', mt5_account_number: login, ...overrides }))
  recordOffset(db, { account_id: account.id, login, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
  // The day's symbol by the 2026-10-28 rule: the account's latest #plan's (`daySymbolFor`).
  createCard(db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
    day: DAY, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 369_240, stop_price_scaled: 369_680, target_price_scaled: 368_360,
    occurred_at: `${DAY}T12:58:40.000+03:30`, created_at: `${DAY}T12:58:40.000+03:30`,
  }), BY_OWNER)
  return account
}

/** He turns it on for the folder the switch named. */
export function turnOn(db: Db, accountId: string, folder: string, version: number = SCAN_CONSENT_VERSION): void {
  setScanSwitch(db, accountId, { on: true, consent: { consent_version: version, consented_at: '2026-12-09T09:00:00.000Z', consented_folder: folder } })
}

export function watching(account: Account, at: string = '2026-12-09T13:42:03+03:30', login: number = LOGIN): GuardStatus {
  return {
    state: 'watching', account_id: account.id, login, at, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
    day_pnl_minor: 870, balance_at_day_start_minor: 1_009_310, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [],
    weights: { news_active: [], drawdown_active: false }, sizing: null, prop: null, trades: null,
    budget: { budget_minor: 30_000, halved: false, used: { state: 'known', open_risk_minor: 12_300, used_minor: 12_300 }, lock: null },
  }
}

export function snapshotOf(login: number = LOGIN, atMs: number = Date.parse('2026-12-09T13:42:03+03:30')): LastSnapshot {
  const snapshot: LiveSnapshot = {
    account: { number: login, currency: 'USD', balance_minor: 1_013_420, equity_minor: 1_010_180 },
    positions: [{
      ticket: 'POSITION:1234567890', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 30, price_scale: 100, entry_scaled: 368_250,
      stop_scaled: 367_840, target_scaled: 369_070, profit_minor: -3_240, swap_minor: 0, opened_broker_time_unix: brokerSeconds('2026-12-09 11:58:21'),
    }],
  }
  return { snapshot, atMs }
}

export interface QuoteStub extends QuoteSource {
  readonly asked: string[]
  /** What the next reads answer, in turn; the last one stands after. */
  answers: QuoteReading[]
}

export function quoteOf(login: number = LOGIN, overrides: Partial<BrokerQuote> = {}): QuoteReading {
  return {
    state: 'present',
    quote: { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 368_142, ask_scaled: 368_152, quote_time: brokerSeconds('2026-12-09 12:12:04'), account_login: login, server: SERVER, ...overrides },
  }
}

export function quoteStub(order: string[] = []): QuoteStub {
  const stub: QuoteStub = {
    asked: [], answers: [quoteOf()],
    readQuote(symbol) {
      stub.asked.push(symbol)
      order.push('quote')
      const answer = stub.answers.length > 1 ? stub.answers.shift() : stub.answers[0]
      return Promise.resolve(answer ?? { state: 'absent', reason: 'connector' })
    },
  }
  return stub
}

export interface BarsStub extends OhlcBarsSource {
  readonly asked: { readonly from: number; readonly to: number }[]
  /** Null: every read answers no connector. */
  answer: ((from: number, to: number) => OhlcBarsReading) | null
}

/** One bar a minute over `[from, to]`, up to the minute forming at `brokerNow`, at scale 100 — prices from the minute. */
export function barsUpTo(brokerNow: number): (from: number, to: number) => OhlcBarsReading {
  return (from, to) => {
    const last = Math.min(to, Math.floor(brokerNow / 60) * 60)
    const bars = []
    for (let time = Math.ceil(from / 60) * 60; time <= last; time += 60) {
      const base = 360_000 + ((time / 60) % 900)
      bars.push({ time, open_scaled: base, high_scaled: base + 40, low_scaled: base - 30, close_scaled: base + 10 })
    }
    return { state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100, bars } }
  }
}

export function barsStub(order: string[] = [], brokerNow: number = brokerOf(NOW_MS)): BarsStub {
  const stub: BarsStub = {
    asked: [], answer: barsUpTo(brokerNow),
    readOhlcBars(_symbol, from, to) {
      stub.asked.push({ from, to })
      order.push('bars')
      return Promise.resolve(stub.answer === null ? { state: 'absent', reason: 'connector' } : stub.answer(from, to))
    },
  }
  return stub
}

/** A state file of the folder, parsed — or null when there is none. */
export function stateIn(folder: string, login: number = LOGIN, symbol = 'XAUUSD'): Record<string, unknown> | null {
  const file = path.join(folder, `state_${String(login)}_${symbol}.json`)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> : null
}
