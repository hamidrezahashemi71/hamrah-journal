import { describe, expect, it } from 'vitest'

import { chargedOutput } from './client.ts'

/**
 * `data-integrity-reviewer`, AI-1A S1: the API counts output once, in the stream's last event. Red-proof, against this
 * file alone: `chargedOutput` returning `seen.outputTokens` always — the middle case went red.
 */
describe('what a stopped call is charged', () => {
  it('a finished count is the count', () => {
    expect(chargedOutput({ started: true, counted: true, outputTokens: 812, maxTokens: 4096 })).toBe(812)
  })

  it('a call that started and never reached its count is charged its whole max_tokens — over, never under', () => {
    expect(chargedOutput({ started: true, counted: false, outputTokens: 0, maxTokens: 4096 })).toBe(4096)
  })

  it('a call refused before it started spent nothing', () => {
    expect(chargedOutput({ started: false, counted: false, outputTokens: 0, maxTokens: 4096 })).toBe(0)
  })
})
