import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addPrepRun } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0095 on a journal that already exists** (DAY-SYMBOLS-1, D-1216, D-1217; the plan's §5): `day_contexts.symbol`,
 * and every call already made given the symbol its day proves — or none. Each class of the plan's table is seeded on a
 * journal at 0094 BEFORE the file applies: the cards, proposals and prep runs by today's repository (none of their tables
 * moved after 0094), the calls by raw SQL (their table did). Every account defines XAUUSD then US30, as every test
 * account does; EURUSD is a symbol no account defines.
 *
 * Red-proofs, each against this file alone: the resolver without its PROPOSAL/RECHECK branch; binned cards left out; the
 * definitions lookup taken out; tab D read alone.
 */
const MIGRATION = '0095_day_symbols.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const D = '2026-12-15'
const NEXT = '2026-12-16'
const LATER = '2026-12-17'

type Source = 'OWNER' | 'PROPOSAL' | 'RECHECK' | null
interface Named {
  readonly kind: 'TRADE' | 'PLAN' | 'ANALYSIS'
  readonly symbol: string
  readonly on?: string
  readonly binned?: true
}
/** The column each kind names its symbol in — the one the migration reads, `coalesce(analysis_symbol, symbol)`. */
const SYMBOL_COLUMN = { TRADE: 'symbol', PLAN: 'symbol', ANALYSIS: 'analysis_symbol' } as const satisfies Record<Named['kind'], keyof Card>
interface Case {
  readonly source: Source
  readonly cards?: readonly Named[]
  readonly proposal?: string
  readonly prep?: readonly string[]
}

let temp: TempDb
let scratch: string
let journal: Db
let serial = 0
beforeEach(() => {
  temp = makeTempDb('none')
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0095-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0094.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // XAUUSD, then US30, for every account made below
})
afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const nextId = (): string => {
  serial += 1
  return `00000000-0000-4000-8000-${String(serial).padStart(12, '0')}`
}
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

function card(accountId: string, named: Named): void {
  const day = named.on ?? D
  const base = { day, occurred_at: `${day}T11:00:00+03:30`, deleted_at: named.binned === true ? `${day}T12:00:00+03:30` : null }
  const fields: Partial<Card> = { ...base, [SYMBOL_COLUMN[named.kind]]: named.symbol }
  createCard(journal, makeCardOfKind(accountId, CARD_KINDS[named.kind], { id: nextId(), ...fields }), BY_OWNER)
}

/** One account holding one day as the case says, and one call on it; the call's id. */
function seed(c: Case): string {
  const accountId = createAccount(journal, makeAccount({ id: nextId(), name: `Case ${String(serial)}` })).id
  for (const named of c.cards ?? []) card(accountId, named)
  if (c.proposal !== undefined) {
    addContextProposal(journal, { id: nextId(), account_id: accountId, broker_day: D, symbol: c.proposal, label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: `${D}T10:00:04+03:30` })
  }
  for (const symbol of c.prep ?? []) {
    addPrepRun(journal, {
      id: nextId(), account_id: accountId, broker_day: D, symbol, label: 'RANGE', ratio_bp: 4_257, move_atr_hundredths: 801,
      atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${D}T09:30:00`, imported_at: INSTANT, source: 'indicator', card_id: null,
    }, [])
  }
  return call(accountId, c.source)
}

function call(accountId: string, source: Source): string {
  const id = nextId()
  const at = `${D}T12:30:00+03:30`
  journal.prepare('INSERT INTO day_contexts (id, account_id, day, context, set_at, note, source, measured_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, accountId, D, 'RANGE', at, '', source, source === 'RECHECK' ? at : null)
  return id
}

const symbolOf = (id: string): unknown => (journal.prepare('SELECT symbol FROM day_contexts WHERE id = ?').get(id) as { symbol: unknown }).symbol

describe('0095 on a journal that already exists', () => {
  it('is the one after 0094', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0094_risk_frame.sql')
  })

  it('adds one column to day_contexts, and changes no other object and nothing but that column', () => {
    const owner = seed({ source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }] })
    const schema = (): unknown[] => journal.prepare("SELECT name, sql FROM sqlite_master WHERE name <> 'day_contexts' ORDER BY type, name").all()
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('schema_migrations', 'day_contexts') ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    // No ORDER BY: one table is WITHOUT ROWID (0086), and an unchanged table reads in one order both times.
    const everything = (): Record<string, unknown[]> => Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()]))
    const calls = (): unknown[] => journal.prepare('SELECT id, account_id, day, context, set_at, note, source, measured_at FROM day_contexts ORDER BY rowid').all()
    const [objects, rows, before] = [schema(), everything(), calls()]

    apply()

    expect(schema()).toEqual(objects)
    expect(everything()).toEqual(rows)
    expect(calls()).toEqual(before)
    const column = (journal.pragma('table_info(day_contexts)') as { name: string; type: string; notnull: number; dflt_value: unknown }[]).at(-1)
    expect(column).toMatchObject({ name: 'symbol', type: 'TEXT', notnull: 0, dflt_value: 'NULL' })
    expect(symbolOf(owner)).toBe('XAUUSD')
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it.each<[string, Case, string | null]>([
    ['a PROPOSAL call on a day naming two: the proposal’s', { source: 'PROPOSAL', proposal: 'US30', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'PLAN', symbol: 'US30' }] }, 'US30'],
    ['a RECHECK on 12-15’s shape — re-checked on XAUUSD, a US30 trade beside it: XAUUSD', { source: 'RECHECK', proposal: 'XAUUSD', cards: [{ kind: 'TRADE', symbol: 'US30' }] }, 'XAUUSD'],
    ['a RECHECK with no proposal row, one symbol named: by the OWNER rule', { source: 'RECHECK', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }] }, 'XAUUSD'],
    ['a PROPOSAL with no proposal row, two symbols named: none', { source: 'PROPOSAL', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'PLAN', symbol: 'US30' }] }, null],
    ['an OWNER call whose day holds one binned PLAN alone: its symbol', { source: 'OWNER', cards: [{ kind: 'PLAN', symbol: 'US30', binned: true }] }, 'US30'],
    ['an OWNER call whose day holds one ANALYSIS: its analysis symbol', { source: 'OWNER', cards: [{ kind: 'ANALYSIS', symbol: 'US30' }] }, 'US30'],
    ['a call from before 0075 on a prep-run-only day: the run’s', { source: null, prep: ['US30'] }, 'US30'],
    ['an OWNER call on 10-06’s shape — XAUUSD and US30 traded: none', { source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'TRADE', symbol: 'US30' }] }, null],
    ['an OWNER call on 12-14’s shape — XAUUSD on its tab, US30 on the next: none', { source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'PLAN', symbol: 'US30', on: NEXT }] }, null],
    ['an OWNER call whose one trade was filed on the next tab (a late fill): its symbol', { source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD', on: NEXT }] }, 'XAUUSD'],
    ['an OWNER call whose day names nothing, the day after next included: none', { source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD', on: LATER }] }, null],
    ['an OWNER call whose day names only a symbol the account does not define: none', { source: 'OWNER', cards: [{ kind: 'ANALYSIS', symbol: 'EURUSD' }] }, null],
    ['an OWNER call whose day names an undefined symbol and a defined one: none', { source: 'OWNER', cards: [{ kind: 'ANALYSIS', symbol: 'EURUSD' }, { kind: 'TRADE', symbol: 'XAUUSD' }] }, null],
    ['a RECHECK on a proposal of an undefined symbol: none, never the day’s other', { source: 'RECHECK', proposal: 'EURUSD', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }] }, null],
    ['an OWNER call whose day names one symbol four ways: it', { source: 'OWNER', proposal: 'XAUUSD', prep: ['XAUUSD'], cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'PLAN', symbol: 'XAUUSD', on: NEXT }] }, 'XAUUSD'],
    ['an OWNER call on a day his since-12-16 shape — a prep run for each: none', { source: 'OWNER', proposal: 'XAUUSD', prep: ['XAUUSD', 'US30'] }, null],
  ])('gives %s', (_what, c, expected) => {
    const id = seed(c)
    apply()
    expect(symbolOf(id)).toBe(expected)
  })

  it('a second run of its UPDATE changes no value — the values compared, not `changes`', () => {
    const ids = [
      seed({ source: 'PROPOSAL', proposal: 'US30', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }] }),
      seed({ source: 'OWNER', cards: [{ kind: 'TRADE', symbol: 'XAUUSD' }, { kind: 'TRADE', symbol: 'US30' }] }),
      seed({ source: null, prep: ['XAUUSD'] }),
    ]
    apply()
    const values = (): unknown[] => ids.map(symbolOf)
    const first = values()
    expect(first).toEqual(['US30', null, 'XAUUSD'])
    const update = fs.readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8').split(/^UPDATE /m)[1]
    if (update === undefined) throw new Error('0095 holds its UPDATE')
    journal.exec(`UPDATE ${update}`)
    expect(values()).toEqual(first)
  })
})

describe('what the column holds, on the latest schema', () => {
  it('takes a symbol of 1 to 32 characters and none, and refuses an empty one, 33 characters and a BLOB — by name', () => {
    const latest = makeTempDb()
    try {
      const accountId = createAccount(latest.db, makeAccount()).id
      const asked = (symbol: unknown): string => {
        try {
          latest.db.prepare("INSERT INTO day_contexts (id, account_id, day, context, set_at, note, source, symbol) VALUES (?, ?, ?, 'UP', ?, '', 'OWNER', ?)")
            .run(nextId(), accountId, D, `${D}T09:00:00+03:30`, symbol)
          return 'taken'
        } catch (error) {
          return (error as Error).message.replace('CHECK constraint failed: ', '')
        }
      }
      for (const symbol of ['XAUUSD', 'X', 'X'.repeat(32), null]) expect(asked(symbol), String(symbol)).toBe('taken')
      for (const symbol of ['', 'X'.repeat(33), Buffer.from('XAUUSD')]) expect(asked(symbol), String(symbol)).toBe('day_context_symbol_is_a_symbol')
    } finally {
      latest.cleanup()
    }
  })
})
