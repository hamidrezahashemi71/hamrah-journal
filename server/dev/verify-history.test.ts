import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { beforeLine, fileHistory, isComplete, totalLine, type VerifyRecord } from './verify-history.ts'

/**
 * **The gate's own record of what each stage took** (D-959) — in a temp folder of this test's, never his
 * `node_modules/.cache/hamrah-verify/history.jsonl`.
 */
const STAGES = ['typecheck', 'lint', 'unit', 'integration', 'e2e-s1', 'e2e-s2', 'e2e-s3', 'e2e-s4'] as const

function run(over: Partial<VerifyRecord> = {}): VerifyRecord {
  return {
    at: '2026-11-11T21:04:00+03:30', tree: 'a'.repeat(40), resume: false, ready: true, total_s: 1530, start_time: '  start time   453 ms',
    stages: STAGES.map((stage, at) => ({ stage, result: 'ok' as const, s: (at + 1) * 10 })),
    ...over,
  }
}

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true })
})
function historyFile(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-verify-history-'))
  folders.push(folder)
  return path.join(folder, 'cache', 'history.jsonl')
}

describe('which run is a "before"', () => {
  it('a full run, green or red, every stage ran to a result', () => {
    expect(isComplete(run())).toBe(true)
    expect(isComplete(run({ ready: false, stages: run().stages.map((stage) => (stage.stage === 'e2e-s2' ? { ...stage, result: 'failed' as const } : stage)) }))).toBe(true)
  })

  it('never a --resume run, nor one that stopped early', () => {
    expect(isComplete(run({ resume: true }))).toBe(false)
    expect(isComplete(run({ stages: run().stages.map((stage, at) => (at > 2 ? { ...stage, result: 'not run' as const, s: null } : stage)) }))).toBe(false)
    expect(isComplete(run({ stages: [] }))).toBe(false)
  })
})

describe('the file', () => {
  it('nothing recorded yet: no "before", and the line says so', () => {
    expect(fileHistory(historyFile()).lastComplete()).toBeNull()
    expect(beforeLine(null)).toMatch(/^ {2}before +none recorded/)
  })

  it('keeps a line a run, and offers the last complete one — not a later resume', () => {
    const history = fileHistory(historyFile())
    history.append(run({ total_s: 1000 }))
    history.append(run({ total_s: 1530 }))
    history.append(run({ resume: true, total_s: 40 }))
    expect(history.lastComplete()?.total_s).toBe(1530)
  })

  it('passes over a damaged line rather than throwing', () => {
    const file = historyFile()
    const history = fileHistory(file)
    history.append(run({ total_s: 1530 }))
    fs.appendFileSync(file, '{"at": "half a line\n')
    expect(history.lastComplete()?.total_s).toBe(1530)
  })
})

describe('the summary lines', () => {
  it('"before" names when, which tree, and every stage’s seconds', () => {
    expect(beforeLine(run())).toBe('  before       2026-11-11 21:04, tree aaaaaaaa: typecheck 10s · lint 20s · unit 30s · integration 40s · e2e-s1 50s · e2e-s2 60s · e2e-s3 70s · e2e-s4 80s · total 1530s')
    expect(beforeLine(run({ ready: false }))).toContain('tree aaaaaaaa (red):')
  })

  it('"total" is this run’s wall clock', () => {
    expect(totalLine(1530)).toBe('  total        1530s                — this run, wall clock (recorded for the next run\'s "before")')
  })
})
