import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import type { Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { settleNotPlaced } from '../repository/executor-settles.ts'
import { makeAccount } from './fixtures.ts'
import { rowsPrint, tablesOf } from './rows-print.ts'
import { makeTempDb, type TempDb } from './temp-db.ts'

/**
 * **The digest «his journal untouched» rests on** (`rows-print.ts`) — over the newest schema, so a table it cannot read is red
 * here and not in the gate's e2e stage alone. Red-proofs, this file alone: every table read by `rowid`, as before
 * ("no such column" — all four red); a table with no rowid left out, or read empty; the rows left out; the first row alone.
 */
let temp: TempDb
let db: Db
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  db = temp.db
  accountId = createAccount(db, makeAccount({})).id
  insertExecutorOrder(db, {
    id: 'wrns80gb', account_id: accountId, plan_card_id: null, login: 53_270_668, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_000,
    expires_broker: '2026-11-24T13:57:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
    doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: '2026-11-24T13:06:21', ended_cause: null,
    expires_at: '2026-11-24T11:57:00.000Z', replaces: null, last_ack_n: 1, created_at: '2026-11-24T11:05:14.000Z', updated_at: '2026-11-24T11:06:21.000Z',
  })
})
afterEach(() => {
  temp.cleanup()
})

const settle = (at: string): boolean => settleNotPlaced(db, { id: 'wrns80gb', n: 1, at, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS })

describe('the digest of a journal’s rows', () => {
  it('reads every table of the newest schema, those with no rowid too — and the same rows twice the same', () => {
    const noRowid = db.prepare("SELECT name FROM pragma_table_list WHERE schema = 'main' AND wr = 1 ORDER BY name").all()
    expect(noRowid).toEqual([{ name: 'executor_settlements' }])
    expect(tablesOf(db)).toContain('executor_settlements')
    expect(rowsPrint(db)).toBe(rowsPrint(db))
  })

  it('a row written, rewritten or taken out is seen — in a table with a rowid', () => {
    const before = rowsPrint(db)
    db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run('another name', accountId)
    const renamed = rowsPrint(db)
    expect(renamed).not.toBe(before)
    db.prepare('DELETE FROM executor_orders').run()
    expect(rowsPrint(db)).not.toBe(renamed)
  })

  it('and in one without: the decision alone, the order’s row put back as it was', () => {
    const row = db.prepare('SELECT * FROM executor_orders').get()
    const before = rowsPrint(db)
    const answered = db.transaction(() => {
      expect(settle('2026-11-24T11:07:30.000Z')).toBe(true)
      // The order's own row as it stood: what differs from here on is the settlement, and nothing else.
      db.exec('DROP TRIGGER executor_doubt_is_kept')
      db.prepare("UPDATE executor_orders SET doubt = NULL, settled_by = NULL, settled_at = NULL, updated_at = '2026-11-24T11:06:21.000Z'").run()
      expect(db.prepare('SELECT * FROM executor_orders').get()).toEqual(row)
      return rowsPrint(db)
    })()
    expect(answered).not.toBe(before)
  })

  it('two decisions of one order are read in their own order, and each is seen', () => {
    expect(settle('2026-11-24T11:07:30.000Z')).toBe(true)
    const one = rowsPrint(db)
    db.prepare(`INSERT INTO executor_settlements SELECT order_id, seq + 1, decided_by, verdict, order_ticket, position_ticket, ended_broker, decided_at, read_at,
      prior_status, prior_refusal, prior_retcode, prior_ended_broker FROM executor_settlements`).run()
    expect(rowsPrint(db)).not.toBe(one)
  })
})
