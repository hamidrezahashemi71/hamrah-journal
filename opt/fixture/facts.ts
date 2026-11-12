import fs from 'node:fs'
import path from 'node:path'

import { OPT_OUT } from '../lib/harness.ts'

/** What the fixture is, fixed in code so every OPT run agrees on it (OPT-0). */
export const FIXTURE = {
  /** The frozen clock of goldens and the visual baseline: a Wednesday afternoon, the 30-card day's own "now". */
  frozenAt: '2026-11-11T16:20:00+03:30',
  day: '2026-11-11',
  earlierDays: ['2026-11-10', '2026-11-09'],
  openedOn: '2026-11-02',
  accountName: 'OPT fixture — FTMO 10K',
  archivedName: 'OPT fixture — old demo',
} as const

export interface FixtureFacts {
  readonly frozenAt: string
  readonly day: string
  readonly earlierDays: readonly string[]
  readonly openedOn: string
  readonly accountName: string
  readonly archivedName: string
  readonly accountId: string
  readonly archivedAccountId: string
  readonly dayCards: number
  readonly builtAt: string
}

/** The built fixture's ids — written by `seed.ts`. */
export function readFixtureFacts(): FixtureFacts {
  return JSON.parse(fs.readFileSync(path.join(OPT_OUT, 'fixture', 'fixture.json'), 'utf8')) as FixtureFacts
}
