import { describe, expect, it } from 'vitest'

import type { AiPosition } from '../ai/gate.ts'
import { ACCOUNT, OTHER_ACCOUNT, watching } from '../../server/test-support/tips.ts'
import { positionOf, type GuardPosition } from './position-of.ts'

/**
 * **`positionOf`, moved verbatim** (MENTOR-1B, scope-warden's cut 6): «گفت‌وگو»'s gate gets the very answers it got in
 * `server/ai/service.ts` — flat only when the guard watches this account and counts none open; unknown never flat
 * (WAIT-1). The tips' journal fallback lives in `server/tips/`, not here.
 */
describe('positionOf', () => {
  it('reads OPEN and FLAT only from a guard watching this account with a count', () => {
    expect(positionOf(watching(ACCOUNT, 2), ACCOUNT)).toBe('OPEN')
    expect(positionOf(watching(ACCOUNT, 0), ACCOUNT)).toBe('FLAT')
  })

  it('is UNKNOWN for another account, an older status with no count, and a guard not watching', () => {
    expect(positionOf(watching(OTHER_ACCOUNT, 0), ACCOUNT)).toBe('UNKNOWN')
    expect(positionOf(watching(ACCOUNT, undefined), ACCOUNT)).toBe('UNKNOWN')
    expect(positionOf({ state: 'off' }, ACCOUNT)).toBe('UNKNOWN')
    expect(positionOf({ state: 'absent', reason: 'terminal' }, ACCOUNT)).toBe('UNKNOWN')
  })

  it('answers in «گفت‌وگو»’s own three words', () => {
    const same: AiPosition = positionOf(watching(ACCOUNT, 0), ACCOUNT) satisfies GuardPosition
    expect(['FLAT', 'OPEN', 'UNKNOWN']).toContain(same)
  })
})
