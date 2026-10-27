import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { SimRefused, takeEngineLock } from './engine.ts'

/** One engine per SIM root (SIM-3a, data-integrity-reviewer): the lock, with a live holder and a dead one. */
const scratch: string[] = []
const root = (): string => {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-engine-lock-'))
  scratch.push(made)
  return made
}
afterAll(() => { for (const made of scratch) fs.rmSync(made, { recursive: true, force: true }) })

describe('the engine lock', () => {
  it('is refused while another live process holds it, and released by its holder', () => {
    const folder = root()
    const release = takeEngineLock(folder, process.ppid) // a process that is certainly alive: this test's parent
    expect(() => takeEngineLock(folder)).toThrow(SimRefused)
    expect(() => takeEngineLock(folder)).toThrow(/already playing/)
    release()
    expect(fs.existsSync(path.join(folder, 'engine.lock'))).toBe(false)
    takeEngineLock(folder)()
  })

  it('is taken over from a holder that is gone — a launcher killed outright leaves no folder locked for ever', () => {
    const folder = root()
    const gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout
    fs.writeFileSync(path.join(folder, 'engine.lock'), gone)
    const release = takeEngineLock(folder)
    expect(fs.readFileSync(path.join(folder, 'engine.lock'), 'utf8')).toBe(String(process.pid))
    release()
  })
})
