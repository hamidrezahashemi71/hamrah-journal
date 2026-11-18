import { describe, expect, it } from 'vitest'

import { contextAt, currentContext, referenceCalls } from './alignment.ts'

/**
 * **The call in force, and the day's reference** (UX-10B, D-1019; his plan-mode Q1 of 2026-11-18). An adopted re-check is in
 * force from its own instant: a fill before it stays judged by the call before it. The reference leaves it out, and keeps
 * a call from before 0075, which has no source at all.
 */
const at = (hhmm: string): string => `2026-11-12T${hhmm}:00+03:30`
const OWNER = { context: 'UP', set_at: at('09:00'), source: 'OWNER' } as const
const RECHECK = { context: 'DOWN', set_at: at('12:00'), source: 'RECHECK' } as const
const OLD = { context: 'RANGE', set_at: at('08:00'), source: null } as const

describe('an adopted re-check', () => {
  it('is in force from its press on, and an earlier fill keeps the call before it', () => {
    const calls = [OWNER, RECHECK]
    expect(contextAt(calls, Date.parse(at('11:59')))?.context).toBe('UP')
    expect(contextAt(calls, Date.parse(at('12:00')))?.context).toBe('DOWN')
    expect(currentContext(calls)?.context).toBe('DOWN')
  })

  it('is no part of the day’s reference', () => {
    expect(currentContext(referenceCalls([OWNER, RECHECK]))?.context).toBe('UP')
    expect(currentContext(referenceCalls([RECHECK]))).toBeNull()
  })
})

describe('a call from before 0075', () => {
  it('stays one of his: a missing source is not a re-check', () => {
    expect(referenceCalls([OLD])).toEqual([OLD])
    const unstamped: { readonly source?: null; readonly set_at: string } = { set_at: at('09:00') }
    expect(referenceCalls([unstamped])).toHaveLength(1)
  })
})
