import { describe, expect, it } from 'vitest'

import { PauseRefused } from '../repository/day-pauses.ts'
import { WriteRefused } from '../repository/refusals.ts'
import { toErrorResponse } from './error-response.ts'

/**
 * **A refusal with a code — strictly additive** (PAUSE-1, D-1119; scope-warden's condition 6). The page turns a code into
 * his words (C3); a refusal with none answers exactly as it did before the code existed.
 */
class Plain extends WriteRefused {
  override name = 'Plain'
}

describe('toErrorResponse', () => {
  it('a refusal with no code: 400, `{ error }` alone — byte for byte as before', () => {
    const answer = toErrorResponse(new Plain('a plan waits for its trigger only when it is made from a prep card'))
    expect(answer.status).toBe(400)
    expect(JSON.stringify(answer.body)).toBe('{"error":"a plan waits for its trigger only when it is made from a prep card"}')
  })

  it('a pause: 409 with its code and its end — the English kept for the log', () => {
    const answer = toErrorResponse(new PauseRefused({ span: 'TIMED', ends_at: '2026-12-02T12:30:00.000Z' }))
    expect(answer.status).toBe(409)
    expect(JSON.stringify(answer.body)).toBe('{"error":"the day is paused — no new plan until the pause ends","refused":"PAUSED","until":{"span":"TIMED","ends_at":"2026-12-02T12:30:00.000Z"}}')
  })
})
