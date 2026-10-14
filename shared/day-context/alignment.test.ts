import { describe, expect, it } from 'vitest'

import { alignmentOf, contextAt, currentContext } from './alignment.ts'

/** The owner's table (CTX-1 item 2): with = LONG & صعودی or SHORT & نزولی; range = رنج; against = the other two. */
describe('alignmentOf', () => {
  it.each([
    { direction: 'LONG', context: 'UP', alignment: 'WITH' },
    { direction: 'SHORT', context: 'DOWN', alignment: 'WITH' },
    { direction: 'LONG', context: 'RANGE', alignment: 'RANGE' },
    { direction: 'SHORT', context: 'RANGE', alignment: 'RANGE' },
    { direction: 'LONG', context: 'DOWN', alignment: 'AGAINST' },
    { direction: 'SHORT', context: 'UP', alignment: 'AGAINST' },
  ] as const)('$direction on a $context day is $alignment', ({ direction, context, alignment }) => {
    expect(alignmentOf(direction, context)).toBe(alignment)
  })

  it.each(['LONG', 'SHORT'] as const)('%s on a day with no context is UNSET', (direction) => {
    expect(alignmentOf(direction, null)).toBe('UNSET')
  })
})

/**
 * His example: نزولی at 08:10, changed to رنج at 09:43 (Tehran, +03:30). A fill is judged by the call in force at its
 * fill time — a LONG at 09:42 was against the day, one at 09:44 was in a range, one at 08:00 had no context yet.
 */
describe('contextAt — the call in force at the fill', () => {
  const calls = [
    { context: 'DOWN', set_at: '2026-10-14T08:10:00+03:30' },
    { context: 'RANGE', set_at: '2026-10-14T09:43:00+03:30' },
  ] as const
  const at = (clock: string): number => Date.parse(`2026-10-14T${clock}+03:30`)

  it('is the earlier call a minute before the change', () => {
    expect(contextAt(calls, at('09:42:00'))?.context).toBe('DOWN')
    expect(alignmentOf('LONG', contextAt(calls, at('09:42:00'))?.context ?? null)).toBe('AGAINST')
  })

  it('is the later call from the instant it was made', () => {
    expect(contextAt(calls, at('09:43:00'))?.context).toBe('RANGE')
    expect(alignmentOf('LONG', contextAt(calls, at('09:44:00'))?.context ?? null)).toBe('RANGE')
  })

  it('is none before the first call', () => {
    expect(contextAt(calls, at('08:00:00'))).toBeNull()
  })

  it('compares instants, not the text: a call stamped in UTC is the same moment', () => {
    const utc = [{ context: 'UP', set_at: '2026-10-14T05:00:00Z' }] as const // 08:30 in Tehran
    expect(contextAt(utc, at('08:29:59'))).toBeNull()
    expect(contextAt(utc, at('08:30:00'))?.context).toBe('UP')
  })

  it('takes the later-made of two calls at one instant', () => {
    const same = [{ context: 'UP', set_at: '2026-10-14T09:00:00+03:30' }, { context: 'RANGE', set_at: '2026-10-14T09:00:00+03:30' }] as const
    expect(contextAt(same, at('09:00:00'))?.context).toBe('RANGE')
  })

  it('makes the day\'s context its latest call', () => {
    expect(currentContext(calls)?.context).toBe('RANGE')
    expect(currentContext([])).toBeNull()
  })
})
