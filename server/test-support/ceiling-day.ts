import fs from 'node:fs'
import path from 'node:path'

import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix, brokerDayStart, brokerMidnight, brokerNowUnix, DAY_SECONDS, utcOfBrokerUnix } from '../../shared/broker-day.ts'
import {
  brokerUnixOf, CEILING_CASES, CEILING_INSTRUMENTS, CEILING_LIMITS, CEILING_SOD_MINOR, LOTS_HUNDREDTHS, pricesOf,
  type CaseOrder, type CaseTrade, type CeilingCase, type CeilingSymbol,
} from '../../shared/live-guard/fixtures/ceiling-cases.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { openDb, type Db } from '../db/connection.ts'
import { migrate } from '../db/migrate.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard, testId } from './fixtures.ts'
import { NO_EVIDENCE, NO_READING } from './instrument-row.ts'

/**
 * **The equality test's fixture journal** (SIZE-CEIL-1, D-1252): `CEILING_CASES`, one account each, written through the
 * journal's own migrations and repositories for the broker day it is built on — the chat's `risk_state.py` has no instant of
 * its own, so it must be run on that same day. The broker's clock is UTC+2, the script's own default.
 */
export const BROKER_OFFSET_MINUTES = 120
const SCRIPT_MONDAY = 1

let number = 0
const next = (): number => (number += 1)

export function seedCeilingCase(db: Db, one: CeilingCase, dayStart: number): string {
  const at = utcOfBrokerUnix(dayStart, BROKER_OFFSET_MINUTES)
  const login = 90_000_000 + next()
  const day = brokerDayOfUnix(dayStart)
  const sod = one.sod_minor ?? CEILING_SOD_MINOR
  const { prop_open_risk_max_bp, ...limits } = CEILING_LIMITS
  const { id: accountId } = createAccount(db, makeAccount({ name: one.id, initial_balance_minor: sod, mt5_account_number: login, ...limits }))
  saveGuardSettings(db, accountId, { ...DEFAULT_GUARD_SETTINGS, prop_open_risk_max_bp }, at)
  for (const symbol of Object.keys(CEILING_INSTRUMENTS) as CeilingSymbol[]) {
    if (symbol === 'US30' && one.us30 !== true) continue
    defineInstrument(db, { account_id: accountId, symbol, ...CEILING_INSTRUMENTS[symbol], value_source: 'SEEDED', ...NO_EVIDENCE, ...NO_READING, created_at: at, updated_at: at })
  }
  recordOffset(db, { account_id: accountId, login, broker_day: day, offset_minutes: BROKER_OFFSET_MINUTES, measured_at: at })
  // R15's row is where the script reads the day's start; a stale day has the day before's alone.
  const read = brokerDayOfUnix(one.stale === true ? dayStart - DAY_SECONDS : dayStart)
  recordAlert(db, {
    id: testId('r15'), account_id: accountId, rule: 'R15', level: 1, subject: '', step: 0, broker_day: read, broker_time: `${read}T00:00:05`, day: read,
    occurred_at: utcOfBrokerUnix(brokerMidnight(read) + 5, BROKER_OFFSET_MINUTES), measured: { balance_at_day_start_minor: sod },
  })
  for (const trade of one.trades ?? []) seedTrade(db, accountId, trade, dayStart)
  for (const order of one.orders ?? []) seedOrder(db, accountId, login, order, dayStart)
  return accountId
}

function seedTrade(db: Db, accountId: string, trade: CaseTrade, dayStart: number): void {
  const { entry_scaled, stop_scaled } = pricesOf(trade)
  const stamp = (time: string) => {
    const unix = brokerUnixOf(dayStart, trade, time)
    return { day: brokerDayOfUnix(unix), mt5_broker_time: brokerStampIso(unix), occurred_at: utcOfBrokerUnix(unix, BROKER_OFFSET_MINUTES), mt5_ticket: `DEAL:${String(700_000_000 + next())}` }
  }
  const card = createCard(db, makeTradeCard(accountId, {
    ...stamp(trade.opened), symbol: trade.symbol, direction: trade.direction, entry_price_scaled: entry_scaled, stop_price_scaled: stop_scaled, target_price_scaled: null,
    volume_lots_hundredths: LOTS_HUNDREDTHS, risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: null,
    commission_minor: trade.commission_minor, swap_minor: 0, mt5_position_ticket: `POSITION:${String(800_000_000 + next())}`,
  }), { by: 'system' })
  if (trade.closed === undefined) return
  const { at, net_minor } = trade.closed
  createCard(db, makeResultCard(accountId, {
    ...stamp(at), settles_card_id: card.id, profit_minor: Math.max(0, net_minor), loss_minor: Math.max(0, -net_minor), commission_minor: 0, swap_minor: 0,
  }), { by: 'system' })
}

export function seedOrder(db: Db, accountId: string, login: number, order: CaseOrder, dayStart: number): void {
  const { entry_scaled, stop_scaled } = pricesOf({ symbol: order.symbol, direction: order.direction, opened: '08:00:00', risk_minor: order.risk_minor, commission_minor: 0 })
  const written = dayStart + 8 * 3600
  const at = utcOfBrokerUnix(written, BROKER_OFFSET_MINUTES)
  const end = dayStart + 23 * 3600
  const plan = createCard(db, makeCard(accountId, {
    kind: 'PLAN', day: brokerDayOfUnix(written), occurred_at: at, body: 'plan', symbol: order.symbol, direction: order.direction,
    entry_price_scaled: entry_scaled, stop_price_scaled: stop_scaled, volume_lots_hundredths: LOTS_HUNDREDTHS, risk_input_mode: null,
  }), { by: 'owner' })
  const serial = next()
  insertExecutorOrder(db, {
    id: `ceil${String(serial).padStart(4, '0')}`, account_id: accountId, plan_card_id: plan.id, login, status: order.status, refusal: null, retcode: null, risk_minor: order.risk_minor,
    expires_broker: brokerStampIso(end), expires_at: utcOfBrokerUnix(end, BROKER_OFFSET_MINUTES), order_ticket: order.status === 'PLACED' ? `ORDER:${String(600_000_000 + serial)}` : null,
    position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null,
    ended_cause: null, replaces: null, cancel_retcode: null, cancel_try: null, doubt: null, settled_by: null, settled_at: null, part: null, part_of: null,
    last_ack_n: order.status === 'PLACED' ? 1 : 0, created_at: at, updated_at: at,
  })
}

/**
 * Writes the fixture for the broker day of `now` into a folder of that day's name under `root`, which must not be there yet.
 * One file: the log is folded in before it closes.
 */
export function writeCeilingDay(root: string, now: Date): { readonly db: string; readonly broker_day: string } {
  const dayStart = brokerDayStart(brokerNowUnix(now, BROKER_OFFSET_MINUTES))
  const folder = path.join(root, brokerDayOfUnix(dayStart))
  if (fs.existsSync(folder)) throw new Error(`${folder} is already there: a fixture is never written over one`)
  // The weekly kill's loss is the day before: on a Monday that is last week's.
  if (new Date(dayStart * 1000).getUTCDay() === SCRIPT_MONDAY) throw new Error('on a broker Monday the weekly case has no earlier day of its week: build it on another day')
  fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, 'hamrah.db')
  const db = openDb(file)
  try {
    migrate(db)
    db.transaction(() => { for (const one of CEILING_CASES) seedCeilingCase(db, one, dayStart) })()
    db.pragma('wal_checkpoint(TRUNCATE)')
    db.pragma('journal_mode = DELETE')
  } finally {
    db.close()
  }
  return { db: file, broker_day: brokerDayOfUnix(dayStart) }
}
