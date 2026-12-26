import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { writeCeilingDay } from '../test-support/ceiling-day.ts'

/**
 * **Writes the ceiling's fixture journal for today's broker day** (SIZE-CEIL-1, D-1252) into a new folder under the one it is
 * given, for the chat to run its script on. It opens no journal of his and refuses a folder that is there already.
 *
 *     node server/dev/ceiling-fixture.ts "C:\Forex Trading\ceiling-fixture"
 */
export function writeFixture(root: string, now: Date): { readonly db: string; readonly broker_day: string; readonly sha256: string } {
  const written = writeCeilingDay(root, now)
  return { ...written, sha256: createHash('sha256').update(fs.readFileSync(written.db)).digest('hex') }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2]
  if (root === undefined || !path.isAbsolute(root)) {
    console.error('usage: node server/dev/ceiling-fixture.ts <absolute folder>')
    process.exitCode = 1
  } else {
    console.log(JSON.stringify(writeFixture(root, new Date()), null, 2))
  }
}
