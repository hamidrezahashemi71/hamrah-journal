import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readSlowWaits, slowWaitLines, slowWaitOf, type StepFacts } from './slow-waits.ts'

/** FLAKY-4 (D-1062): which steps are a slow wait, and how each is named. */
const ROOT = path.join(os.tmpdir(), 'repo')
const step = (overrides: Partial<StepFacts>): StepFacts => ({
  category: 'expect', duration: 7_200, title: 'Expect "toHaveAttribute"', location: { file: path.join(ROOT, 'e2e', 'sim-one-window.spec.ts'), line: 143 }, ...overrides,
})

describe('a slow wait', () => {
  it('is an expect over 5 s, named by its spec and line from the repository root', () => {
    expect(slowWaitOf(step({}), 'e2e', ROOT)).toEqual({ where: 'e2e/sim-one-window.spec.ts:143', ms: 7_200, title: 'Expect "toHaveAttribute"', project: 'e2e' })
  })

  it('is not one at 5 s or under, nor any step but an expect, nor one with no place', () => {
    expect(slowWaitOf(step({ duration: 5_000 }), 'e2e', ROOT)).toBeNull()
    expect(slowWaitOf(step({ duration: 4_999 }), 'e2e', ROOT)).toBeNull()
    for (const category of ['pw:api', 'hook', 'fixture', 'test.step']) expect(slowWaitOf(step({ category }), 'e2e', ROOT)).toBeNull()
    expect(slowWaitOf(step({ location: undefined }), 'e2e', ROOT)).toBeNull()
  })

  it('is listed longest first, its seconds to one decimal', () => {
    const waits = [step({ duration: 5_400 }), step({ duration: 9_960, location: { file: path.join(ROOT, 'e2e', 'ux6a.spec.ts'), line: 78 } })]
      .map((one) => slowWaitOf(one, 'e2e-rtl', ROOT))
      .filter((one) => one !== null)
    expect(slowWaitLines(waits)).toEqual([
      'e2e/ux6a.spec.ts:78  10.0 s  [e2e-rtl] Expect "toHaveAttribute"',
      'e2e/sim-one-window.spec.ts:143  5.4 s  [e2e-rtl] Expect "toHaveAttribute"',
    ])
  })
})

describe('the reporter’s file', () => {
  it('reads what was written, and none from a file that is missing, empty or not a list', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-slow-'))
    try {
      const file = path.join(dir, 'slow.json')
      expect(readSlowWaits(file)).toEqual([])
      fs.writeFileSync(file, '')
      expect(readSlowWaits(file)).toEqual([])
      fs.writeFileSync(file, '{"not":"a list"}')
      expect(readSlowWaits(file)).toEqual([])
      const wait = { where: 'e2e/x.spec.ts:1', ms: 6_000, title: 'Expect "toBeVisible"', project: 'e2e' }
      fs.writeFileSync(file, JSON.stringify([wait]))
      expect(readSlowWaits(file)).toEqual([wait])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
