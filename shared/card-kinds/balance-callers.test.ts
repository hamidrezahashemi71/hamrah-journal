import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'

/**
 * **Who may price a card for the BALANCE** (D-340, owner's ruling; day 23B-3).
 *
 * A deposit or a withdrawal moves the balance and is never profit or loss: it must not reach the day's P/L, the
 * daily-loss %, a drawdown, the account's high, a profit lock or any statistic. None of those but the first two exists
 * yet, so a test of each would be a test of nothing. What can be held today is the door they would come through: the
 * functions that price a card **for the balance**. A P/L figure asks `pnlEffectMinor`; one that imports these instead
 * fails here, by file and name, the day it is written.
 *
 * Each file below reads the balance itself, and says why. Adding a file to this list is a decision with a reason —
 * never the way to make a red test green. Tests are not scanned: a test may price a card any way it is checking.
 */
const PRICERS = ['balanceEffectMinor', 'effectOf', 'runningBalance', 'currentBalance'] as const

const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  'server/domain/balance.ts': ['balanceEffectMinor'], // the running and current balance, and the day's START balance
  'server/http/account-balance.ts': ['currentBalance'], // the one path to an account's balance now (D-337)
  'server/http/app.ts': ['currentBalance', 'runningBalance'], // the day view's balance column and header
  'server/domain/sync-plan.ts': ['currentBalance'], // a synced card of today, priced as the write leaves the account (moved here from balance-at-plan.ts, 5L-B)
  'server/sim/player/twin.ts': ['currentBalance'], // the twin opens at his SIM account's balance at his first switch-on (SIM-4, R1)
  'server/domain/rb-check.ts': ['balanceEffectMinor'], // D-312's read-only balance check
  'shared/reconcile/reconcile.ts': ['balanceEffectMinor'], // the journal's balance against MetaTrader's BALANCE
  'client/features/cards/deletion/PermanentDeleteDialog.tsx': ['balanceEffectMinor'], // "this moves the balance"
}

/** Every pricer a file imports, by its exported name — an alias (`import { x as y }`) is caught by `x`. */
export function pricersImportedBy(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false)
  const found: string[] = []
  for (const statement of file.statements) {
    const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue
    for (const element of bindings.elements) {
      const name = (element.propertyName ?? element.name).text
      if ((PRICERS as readonly string[]).includes(name)) found.push(name)
    }
  }
  return found
}

const SOURCES = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter(
  (path) => !/\.test\.tsx?$/.test(path) && path !== 'shared/card-kinds/balance.ts',
)

describe('the balance pricers', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('are imported only by the files that read the balance itself', () => {
    const strays = SOURCES.flatMap((path) => {
      const allowed = ALLOWED[path] ?? []
      return pricersImportedBy(readFileSync(join(ROOT, path), 'utf8'), path)
        .filter((name) => !allowed.includes(name))
        .map((name) => `${path} imports ${name} — a P/L figure asks pnlEffectMinor (D-340)`)
    })
    expect(strays).toEqual([])
  }, 60_000)

  /** An entry for a file that no longer imports what it is allowed is a claim about nothing — and a door left open. */
  it('allows nothing a file does not use', () => {
    const unused = Object.entries(ALLOWED).flatMap(([path, names]) => {
      const imported = pricersImportedBy(readFileSync(join(ROOT, path), 'utf8'), path)
      return names.filter((name) => !imported.includes(name)).map((name) => `${path}: ${name}`)
    })
    expect(unused).toEqual([])
  })

  /** The scanner sees what it must, or the two tests above pass by seeing nothing (§7's banner). */
  it('finds a pricer in a planted statistic, aliased or not', () => {
    const planted = [
      "import { balanceEffectMinor } from '../card-kinds/balance.ts'",
      "import { pnlEffectMinor, currentBalance as start } from '../../server/domain/balance.ts'",
      "import type { BalanceCard } from '../card-kinds/balance.ts'",
    ].join('\n')
    expect(pricersImportedBy(planted, 'shared/stats/drawdown.ts')).toEqual(['balanceEffectMinor', 'currentBalance'])
  })
})
