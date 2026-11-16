import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **A voided alert is counted by no reader — held by the source** (0072, D-1008; scope-warden on HOTFIX-BASIS-1).
 *
 * D-830 refused a `void` column as "a migration that every future reader must still honour". This is how one is
 * honoured: every SQL read of `alert_events` lives in a file named here, each with why it may read the rows raw or how
 * it leaves a voided one out (`COUNTED`); the guard's raw memory of a broker day is read by the guard alone; and no
 * route writes a void — only the migration and a restore (`putBackAlertVoid`). A new reader fails here first, and must
 * choose. Red-proof, against this file alone: `day-review-input.ts` back on the raw `listAlertsOfBrokerDay` — red.
 */
const READS_ALERT_EVENTS: Readonly<Record<string, string>> = {
  'server/repository/alert-events.ts': 'the repository: raw for the guard and the backup, COUNTED for the strip, the review, the proposals',
  'server/repository/challenge-days.ts': 'the challenge breach — COUNTED',
  'server/repository/alert-pushes.ts': 'the phone queue — recent rows only, and a void is written only for a broker day that has ended',
  'server/repository/telegram-sends.ts': 'the Telegram queue — likewise',
  'server/repository/telegram-skips.ts': 'a skip joined to its alert — the strip reads it by the alert, which it no longer shows',
  'server/db/basis-zero.ts': '0050’s audit of the rows it deletes',
  'server/db/alert-voids-0072.ts': '0072’s predicate, mirrored',
}
const RAW_DAY_MEMORY = ['server/live/news.ts', 'server/live/recording.ts', 'server/live/tick.ts']

const SQL_READ = /\b(?:FROM|JOIN)\s+alert_events\b/
const RAW_CALL = /\blistAlertsOfBrokerDay\s*\(/
const VOID_WRITE = /\bINTO\s+alert_voids\b/

describe('a voided alert is counted nowhere', () => {
  const files = [...sourceFilesUnder('server'), ...sourceFilesUnder('shared')].filter((file) => !file.includes('.test.'))
  const matching = (pattern: RegExp, except: string): string[] =>
    files.filter((file) => file !== except && pattern.test(readFileSync(join(ROOT, file), 'utf8'))).sort()

  it('reads alert_events in SQL only where a file says why', () => {
    expect(matching(SQL_READ, '')).toEqual(Object.keys(READS_ALERT_EVENTS).sort())
  }, 60_000)

  it('hands the guard’s raw memory of a broker day to the guard alone', () => {
    expect(matching(RAW_CALL, 'server/repository/alert-events.ts')).toEqual(RAW_DAY_MEMORY)
  }, 60_000)

  it('writes a void only by a restore’s put-back — the migration is SQL, and no route writes one', () => {
    expect(matching(VOID_WRITE, '')).toEqual(['server/repository/alert-events.ts'])
  }, 60_000)

  it.each([
    ['FROM alert_events WHERE id = ?', SQL_READ], ['JOIN alert_events a ON a.id = p.alert_id', SQL_READ],
    ['listAlertsOfBrokerDay(db, id, day)', RAW_CALL], ['INSERT INTO alert_voids (alert_id)', VOID_WRITE],
  ])('would see %s', (text, pattern) => {
    expect(pattern.test(text)).toBe(true)
  })
})
