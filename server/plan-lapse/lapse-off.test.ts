import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { planLapseEnabled } from './pass.ts'

/**
 * **No plan closes by itself in a test run** (UX-11 item 14, D-1030): the loop's passes run in every test server with
 * the guard off, and a spec's back-dated plan — or the OPT fixture's, written hours before its frozen instant — would
 * close within five seconds. On in his journal and the simulator unless named off. Red-proof, this file alone: the line
 * taken out of `playwright.config.ts` — the second case red.
 */
const PLAYWRIGHT = fileURLToPath(new URL('../../playwright.config.ts', import.meta.url))

describe('the lapse rule’s switch', () => {
  it('is on unless named off — in any case and spacing', () => {
    expect(planLapseEnabled({})).toBe(true)
    expect(planLapseEnabled({ HAMRAH_PLAN_LAPSE: '' })).toBe(true)
    expect(planLapseEnabled({ HAMRAH_PLAN_LAPSE: 'off' })).toBe(false)
    expect(planLapseEnabled({ HAMRAH_PLAN_LAPSE: ' OFF ' })).toBe(false)
  })

  it('is off in every e2e shard', () => {
    expect(fs.readFileSync(PLAYWRIGHT, 'utf8')).toMatch(/\n\s+HAMRAH_PLAN_LAPSE: 'off',\n/)
  })
})
