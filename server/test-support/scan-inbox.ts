import fs from 'node:fs'
import path from 'node:path'

import { FILE_CONSENT_VERSION } from '../../shared/scan/door-consent.ts'
import type { Db } from '../db/connection.ts'
import { setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { LOGIN } from './scan-look.ts'

/** **A plan folder, staged** (SCAN-2, D-1270) — its door opened for an account, and files left in it as a program leaves them. */
export function openFileDoor(db: Db, accountId: string, folder: string): void {
  setDoorSwitch(db, accountId, { door: 'files', on: true, consent: { version: FILE_CONSENT_VERSION, at: '2026-12-09T09:00:00.000Z', folder } })
}

export const BLOCK_LINES = ['symbol: XAUUSD', 'side: SHORT', 'entry: 3692.40', 'stop: 3696.80', 'target: 3683.60', 'read_written_broker: 2026-12-09 12:10:00']
export const blockText = (more: readonly string[] = [], login: number | null = LOGIN): string =>
  ['HAMRAH-PLAN 2', ...(login === null ? [] : [`login: ${String(login)}`]), ...BLOCK_LINES, ...more, 'END', ''].join('\n')

export const planFile = (clock: string, day = '20261209'): string => `plan-${day}-${clock}-XAUUSD.txt`

/** A file of the folder, last written `ageSeconds` before `nowMs`. */
export function leave(folder: string, name: string, content: string | Uint8Array, nowMs: number, ageSeconds = 60): string {
  fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, name)
  fs.writeFileSync(file, content)
  const at = new Date(nowMs - ageSeconds * 1000)
  fs.utimesSync(file, at, at)
  return name
}
