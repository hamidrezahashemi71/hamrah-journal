import { describe, expect, it } from 'vitest'

import type { GuardFacts } from './facts.ts'
import { stopsGivenHeartbeat } from './recorder-present.ts'

/**
 * **A fresh heartbeat counts as "recorder present"** (UX-5, D-493).
 *
 * Red-proofs, each run against this file alone: `silent` taken for present; any heartbeat state taken for present;
 * an `unread` day turned into "read, nothing widened" — each turned its own case red.
 */
const NONE: GuardFacts['stops'] = { state: 'none' }
const WIDENED: GuardFacts['stops'] = {
  state: 'read',
  widenings: [{ ticket: 'POSITION:12497401', symbol: 'XAUUSD', price_scale: 1000, from_scaled: 4_195_000, to_scaled: 4_197_500, broker_time_unix: 1_791_800_000 }],
}

describe('whether a recorder is there', () => {
  it('is yes with no event file and a heartbeat that is answering: read, and nothing widened', () => {
    expect(stopsGivenHeartbeat(NONE, 'answering')).toEqual({ state: 'read', widenings: [] })
  })

  it('is no with no event file and a heartbeat gone silent, or none at all', () => {
    expect(stopsGivenHeartbeat(NONE, 'silent')).toBe(NONE)
    expect(stopsGivenHeartbeat(NONE, 'never')).toBe(NONE)
  })

  it.each(['answering', 'silent', 'never'] as const)('leaves what the event files said alone, whatever the heartbeat (%s)', (reader) => {
    expect(stopsGivenHeartbeat(WIDENED, reader)).toBe(WIDENED)
    // A day that could not be read stays unread: a heartbeat says the recorder runs, not that nothing was widened.
    const unread: GuardFacts['stops'] = { state: 'unread' }
    expect(stopsGivenHeartbeat(unread, reader)).toBe(unread)
  })
})
