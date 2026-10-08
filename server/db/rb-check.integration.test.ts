import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { migrateDeliberately } from '../test-support/migrate.ts'
import { openDb } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { main, openForCheck } from './rb-check-cli.ts'

/**
 * **D-312's check reads his journal and writes nothing** (day 23B-1b). It runs on his real `data/hamrah.db` before
 * 0014, so it is tested on a journal **at 0013** — the migrations are copied up to `0013` only, and the rows are
 * written in raw SQL, because the repository writes whatever columns today's schema has.
 *
 * Held: the planted case is listed with the difference R-b makes (−7.00 = −700 minor), the main file's bytes are the
 * same after the run, and a write through a handle opened the way the command opens one is refused.
 */

let root: string
let file: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-rb-check-'))
  const migrations = path.join(root, 'migrations')
  fs.mkdirSync(migrations)
  for (const name of fs.readdirSync(MIGRATIONS_DIR).filter((entry) => entry.endsWith('.sql') && entry < '0014')) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, name), path.join(migrations, name))
  }
  file = path.join(root, 'hamrah.db')
  const db = openDb(file)
  migrateDeliberately(db, migrations)
  const at = '2026-10-06T12:00:00+03:30'
  db.prepare(
    `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on, initial_balance_minor, created_at, updated_at)
     VALUES ('acc', 'Alpari_Demo_2', 'DEMO', 'Alpari', 'USD', '2026-10-06', 1000000, ?, ?)`,
  ).run(at, at)
  const card = db.prepare(
    `INSERT INTO cards (id, account_id, day, kind, occurred_at, body, profit_minor, loss_minor, symbol, direction,
                        mt5_ticket, commission_minor, swap_minor, sort_index, created_at, updated_at)
     VALUES (@id, 'acc', '2026-10-06', @kind, @occurred_at, @body, @profit, @loss, @symbol, @direction,
             @ticket, @commission, @swap, 0, '${at}', '${at}')`,
  )
  const none = { profit: null, loss: null, symbol: null, direction: null, ticket: null, commission: null, swap: null }
  card.run({ ...none, id: 't1', kind: 'TRADE', occurred_at: '2026-10-06T14:01:00+03:30', body: '', symbol: 'XAUUSD',
    direction: 'LONG', ticket: 'DEAL:342038203', commission: -700, swap: 0 })
  card.run({ ...none, id: 'r1', kind: 'RESULT', occurred_at: '2026-10-06T14:03:00+03:30', body: 'TP hit, net of costs',
    profit: 1336, loss: 0 })
  db.pragma('wal_checkpoint(TRUNCATE)')
  db.close()
})

afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(root, { recursive: true, force: true })
})

const hashOf = (target: string): string => createHash('sha256').update(fs.readFileSync(target)).digest('hex')

describe('the R-b check on a journal at 0013', () => {
  it('lists the costed #trade beside the #result of its day, with what R-b would do to the balance', () => {
    const printed: string[] = []
    vi.spyOn(console, 'log').mockImplementation((line: unknown) => { printed.push(String(line)) })
    main(file)
    const text = printed.join('\n')
    expect(text).toContain('#trade 2026-10-06 14:01  XAUUSD  DEAL:342038203  commission -7.00 USD  swap 0.00 USD')
    expect(text).toContain('#result 14:03  net 13.36 USD  typed  "TP hit, net of costs"')
    expect(text).toContain('Balance now (results only):  10,013.36 USD')
    expect(text).toContain('Balance under R-b:           10,006.36 USD')
    expect(text).toContain('Difference:                  -7.00 USD')
  })

  it('writes nothing: the file is the same bytes after the run', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const before = hashOf(file)
    main(file)
    expect(hashOf(file)).toBe(before)
  })

  it('opens the journal so that a write is refused', () => {
    const db = openForCheck(file)
    try {
      expect(() => db.prepare("UPDATE cards SET body = 'x'").run()).toThrow(/readonly/i)
    } finally {
      db.close()
    }
  })
})
