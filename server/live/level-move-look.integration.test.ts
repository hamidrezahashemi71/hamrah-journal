import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { RECORDER_96938_20261015 } from '../../shared/level-moves/fixtures-96938.ts'
import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { createAccount } from '../repository/accounts.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createLevelMoveLook } from './level-moves.ts'

/**
 * **`movesAt` moves only when a move was stored** (FIELD-1G, D-623) — the day view re-reads whenever it moves, so a
 * stamp that moved on a quiet read would make the 5 s status read a 5 s re-read of the whole day. Red-proofs, each run
 * against this file alone: the stamp set on every look; the stamp set when nothing was added.
 */
const LOGIN = 96_938
const files: RecorderFileEntry[] = [{ name: 'events-96938-20261015.csv', text: RECORDER_96938_20261015 }]
const DAY_START = Date.parse('2026-10-15T00:00:00Z') / 1000

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('the level-move look’s stamp', () => {
  it('is null until a look stores a move, then the instant of that look — and stands through every look that stores none', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    expect(temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(account.id).changes).toBe(1)
    let writes = 0
    const keep = createLevelMoveLook({ db: temp.db, newId: () => testId('move'), afterWrite: () => { writes += 1 } })
    const look = (readAtMs: number, at: string, entries = files) => {
      keep.look({ accountId: account.id, login: LOGIN, entries, openTickets: new Set(), dayStartUnix: DAY_START, readAtMs, at })
    }

    look(1, '2026-10-15T13:30:00+03:30', [])
    expect(keep.movesAt()).toBeNull()

    look(2, '2026-10-15T13:30:05+03:30')
    expect(keep.movesAt()).toBe('2026-10-15T13:30:05+03:30')
    expect(writes).toBe(1)

    // The same files read again: nothing new is stored, so nothing moves.
    look(3, '2026-10-15T13:30:10+03:30')
    look(3, '2026-10-15T13:30:15+03:30')
    expect(keep.movesAt()).toBe('2026-10-15T13:30:05+03:30')
    expect(writes).toBe(1)
    expect(keep.writes(), 'one look stored, so one write counted (D-1176)').toBe(1)
  })
})
