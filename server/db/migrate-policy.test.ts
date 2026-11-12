import { describe, expect, it } from 'vitest'

import { aheadMessage, MigrationRefused, newerThanCode, planMigration, refusalMessage } from './migrate-policy.ts'

/**
 * The four branches, one test each.
 *
 * Written this way on `scope-warden`'s ruling rather than as one table: this function is the whole of
 * the fix for a migration that applied itself to the real journal (D-290's correction), and "the table
 * passed" is a weaker statement than "each branch was named and checked". Three of the four are the
 * safe cases; the fourth is the one that matters, and it is the one a future edit would most plausibly
 * get wrong by widening `create` to mean "behind".
 */
describe('planMigration', () => {
  it('does nothing when nothing is pending — every ordinary restart', () => {
    expect(planMigration({ applied: ['0001_init.sql'], pending: [], unknown: [], deliberate: false })).toEqual({
      action: 'none',
      pending: [],
    })
  })

  it('migrates a database that has never been migrated, without being asked', () => {
    // makeTempDb, pnpm db:reset, and a fresh install. There is no journal here to lose.
    expect(planMigration({ applied: [], pending: ['0001_init.sql', '0002_x.sql'], unknown: [], deliberate: false })).toEqual({
      action: 'create',
      pending: ['0001_init.sql', '0002_x.sql'],
    })
  })

  it('REFUSES to upgrade an existing journal when nobody asked', () => {
    // The 2026-10-07 case exactly: eleven applied, 0012 on disk, a start that nobody thought of as a
    // migration. This is the branch the whole module exists for.
    expect(
      planMigration({ applied: ['0001_init.sql'], pending: ['0012_trade_costs.sql'], unknown: [], deliberate: false }),
    ).toEqual({ action: 'refuse', pending: ['0012_trade_costs.sql'] })
  })

  it('upgrades an existing journal only when the request is deliberate', () => {
    expect(planMigration({ applied: ['0001_init.sql'], pending: ['0012_trade_costs.sql'], unknown: [], deliberate: true })).toEqual(
      { action: 'upgrade', pending: ['0012_trade_costs.sql'] },
    )
  })

  /**
   * `deliberate` must change nothing except that one branch. A flag that also licensed a *create* or
   * silenced a *none* would be a second code path through the same decision.
   */
  it('is the only thing `deliberate` changes', () => {
    for (const deliberate of [false, true]) {
      expect(planMigration({ applied: [], pending: ['0001_init.sql'], unknown: [], deliberate }).action).toBe('create')
      expect(planMigration({ applied: ['0001_init.sql'], pending: [], unknown: [], deliberate }).action).toBe('none')
    }
  })
})

/**
 * **A journal ahead of its code is refused, whoever asks** (DEPLOY-1, D-970) — a rollback that did not put the image
 * back, or a development tree's `db:migrate` against his journal. Old code on a newer schema says nothing while it errs.
 */
describe('a journal ahead of this code', () => {
  it('is refused at a start and from db:migrate alike — no request makes old code safe on a newer schema', () => {
    for (const deliberate of [false, true]) {
      expect(planMigration({ applied: ['0066_note1a.sql', '0067_next.sql'], pending: [], unknown: ['0067_next.sql'], deliberate })).toEqual(
        { action: 'ahead', pending: [], unknown: ['0067_next.sql'] },
      )
    }
  })

  it('wins over pending files, so nothing is applied to it first', () => {
    expect(planMigration({ applied: ['0001_a.sql', '0009_z.sql'], pending: ['0002_b.sql'], unknown: ['0009_z.sql'], deliberate: true }).action).toBe('ahead')
  })

  it('is what sorts after the newest file here — not a version merely absent from the folder', () => {
    const files = ['0001_init.sql', '0066_note1a.sql']
    expect(newerThanCode(['0001_init.sql', '0066_note1a.sql', '0067_next.sql', '0068_more.sql'], files)).toEqual(['0067_next.sql', '0068_more.sql'])
    // A stepped migration test: the journal at 0007, a folder holding only 0008. Behind, not ahead.
    expect(newerThanCode(['0001_init.sql', '0007_x.sql'], ['0008_y.sql'])).toEqual([])
    expect(newerThanCode(['0001_init.sql'], [])).toEqual([])
  })

  it('says which versions, which journal, which code, and both ways forward — never a stop', () => {
    const message = aheadMessage({ unknown: ['0067_next.sql'], dbFile: 'C:\\j\\data\\hamrah.db', migrationsDir: 'C:\\live\\server\\db\\migrations' })
    expect(message).toContain('0067_next.sql')
    expect(message).toContain('C:\\j\\data\\hamrah.db')
    expect(message).toContain('C:\\live\\server\\db\\migrations')
    expect(message).toContain('scripts\\release.ps1 <commit>')
    expect(message).toContain('backups\\pre-migration-0067-')
    expect(message).toContain('Nothing has been written.')
    expect(message).not.toContain('-Stop')
    expect(message).not.toContain('install-startup')
  })
})

describe('refusalMessage', () => {
  it('names every pending file, the journal, and the commands to type — a release, or db:migrate in a development checkout', () => {
    const message = refusalMessage({
      pending: ['0012_trade_costs.sql', '0013_us30.sql'],
      dbFile: 'C:\\Forex Trading\\hamrah-journal\\data\\hamrah.db',
    })

    expect(message).toContain('0012_trade_costs.sql')
    expect(message).toContain('0013_us30.sql')
    expect(message).toContain('C:\\Forex Trading\\hamrah-journal\\data\\hamrah.db')
    expect(message).toContain('pnpm db:migrate')
    expect(message).toContain('2 migrations have not been applied')
  })

  it('counts one migration in the singular, because the common case is one', () => {
    expect(refusalMessage({ pending: ['0013_us30.sql'], dbFile: 'x' })).toContain('1 migration has not been applied')
  })

  /**
   * **It must never tell anyone to stop the journal server.** That advice, in `main.ts`' EADDRINUSE
   * text, is what killed the server and the connector twice on 2026-10-07 — `-Stop` acts on both
   * targets (D-291). The refusal is for a pending migration, which no amount of stopping fixes.
   */
  it('recommends no destructive remedy', () => {
    const message = refusalMessage({ pending: ['0013_us30.sql'], dbFile: 'x' })

    expect(message).not.toContain('-Stop')
    expect(message).not.toContain('install-startup')
    expect(message.toLowerCase()).not.toContain('kill')
  })
})

describe('MigrationRefused', () => {
  it('is an Error, so an uncaught one still prints a stack and a non-zero exit', () => {
    const refused = new MigrationRefused('because')

    expect(refused).toBeInstanceOf(Error)
    expect(refused.message).toBe('because')
  })
})
