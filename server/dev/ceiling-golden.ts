import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { ceilingCasesText, CEILING_CASES } from '../../shared/live-guard/fixtures/ceiling-cases.ts'

/**
 * **Turns the output of the chat's `risk_state.py` into the equality test's golden** (SIZE-CEIL-1, D-1252). It runs nothing:
 * it reads what the owner's chat saved beside the fixture, word for word, and refuses a run that is not whole.
 *
 *     node server/dev/ceiling-golden.ts "C:\Forex Trading\ceiling-fixture\<broker day>"
 */
const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')

export function goldenOf(folder: string): Record<string, unknown> {
  const read = (name: string): string => fs.readFileSync(path.join(folder, 'output', name), 'utf8').replaceAll('\r\n', '\n').trimEnd()
  const shas = read('sha256.txt').split('\n').map((line) => line.slice(0, 64))
  const [script_sha256, fixture_sha256] = shas
  if (shas.length !== 2 || fixture_sha256 !== sha256(fs.readFileSync(path.join(folder, 'hamrah.db')))) throw new Error('the script was not run on this fixture')
  const exits = read('exits.txt').split('\n')
  if (exits.length !== CEILING_CASES.length || !exits.every((line, i) => line === `${CEILING_CASES[i]?.id ?? ''} exit 0`)) throw new Error(`not a whole run: ${exits.join(', ')}`)
  return {
    broker_day: path.basename(folder), started_utc: read('started.txt'), finished_utc: read('finished.txt'), script_sha256, fixture_sha256,
    cases_sha256: sha256(ceilingCasesText()),
    output: Object.fromEntries(CEILING_CASES.map((one) => [one.id, read(`${one.id}.txt`).split('\n')])),
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2]
  if (folder === undefined || !path.isAbsolute(folder)) {
    console.error('usage: node server/dev/ceiling-golden.ts <the fixture’s absolute folder>')
    process.exitCode = 1
  } else {
    const file = path.join(import.meta.dirname, '../../shared/live-guard/fixtures/ceiling-day.golden.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `${JSON.stringify(goldenOf(folder), null, 2)}\n`)
    console.log(file)
  }
}
