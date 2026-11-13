import { describe, expect, it } from 'vitest'

import { contextOfPlay, dayContextHolder, playSetupOf } from './day-play.ts'

/**
 * **A play is a setup's name; the day decides which** (PLAY-1A, D-991). Red-proofs, each against this file alone: a
 * retired version pre-filled; the oldest of two marked versions taken; a mark held by the same name counted as another's.
 */
const at = (day: string): string => `2026-11-${day}T09:00:00.000Z`
const setup = (id: string, name: string | null, day_context: 'TREND' | 'RANGE' | null, extra: { retired_at?: string; created_at?: string } = {}) => ({
  id, name, day_context, retired_at: extra.retired_at ?? null, created_at: extra.created_at ?? at('09'),
})

describe('which setup a prep-born plan opens with', () => {
  const list = [
    setup('NONE', null, null),
    setup('sp2l', 'SP2L', null),
    setup('p1v1', 'PLAY-1', 'TREND', { created_at: at('09') }),
    setup('p2v0', 'PLAY-2', 'RANGE', { created_at: at('10') }),
  ]

  it('is the version marked for the play’s day — PLAY_1 a trend day, PLAY_2 a range day', () => {
    expect(contextOfPlay('PLAY_1')).toBe('TREND')
    expect(contextOfPlay('PLAY_2')).toBe('RANGE')
    expect(playSetupOf('PLAY_1', list)?.id).toBe('p1v1')
    expect(playSetupOf('PLAY_2', list)?.id).toBe('p2v0')
  })

  it('is none when no version he still trades carries the mark — the form then asks him', () => {
    expect(playSetupOf('PLAY_2', list.filter((one) => one.id !== 'p2v0'))).toBeNull()
    expect(playSetupOf('PLAY_1', [setup('p1v1', 'PLAY-1', 'TREND', { retired_at: at('11') })])).toBeNull()
  })

  it('is the newest of two marked versions of the play, and the same answer every time', () => {
    const two = [...list, setup('p1v2', 'PLAY-1', 'TREND', { created_at: at('12') })]
    expect(playSetupOf('PLAY_1', two)?.id).toBe('p1v2')
    expect(playSetupOf('PLAY_1', [...two].reverse())?.id).toBe('p1v2')
    const tied = [setup('b', 'PLAY-1', 'TREND'), setup('a', 'PLAY-1', 'TREND')]
    expect(playSetupOf('PLAY_1', tied)?.id).toBe(playSetupOf('PLAY_1', [...tied].reverse())?.id)
  })
})

describe('a guess never made (data-integrity-reviewer m3, n5)', () => {
  it('is none when two different plays carry one mark — only a restore brings that; the form asks', () => {
    expect(playSetupOf('PLAY_1', [setup('a', 'PLAY-1', 'TREND'), setup('b', 'SP2L', 'TREND')])).toBeNull()
    // Two versions of one play, its capitals aside, are still one play.
    expect(playSetupOf('PLAY_1', [setup('a', 'PLAY-1', 'TREND'), setup('b', 'Play-1', 'TREND', { created_at: at('12') })])?.id).toBe('b')
  })

  it('takes the newest by its instant, whatever offset each stamp carries', () => {
    // 09:00Z is later than 12:00+03:30 (08:30Z), though it sorts first as text.
    const list = [setup('older', 'PLAY-1', 'TREND', { created_at: '2026-11-12T12:00:00+03:30' }), setup('newer', 'PLAY-1', 'TREND', { created_at: '2026-11-12T09:00:00Z' })]
    expect(playSetupOf('PLAY_1', list)?.id).toBe('newer')
  })
})

describe('one play per day mark', () => {
  const list = [setup('NONE', null, null), setup('p1v1', 'PLAY-1', 'TREND'), setup('old', 'SP2L', 'RANGE', { retired_at: at('01') })]

  it('names the other play already marked for that day', () => {
    expect(dayContextHolder(list, { name: 'T-3ID', day_context: 'TREND' }, null)).toBe('PLAY-1')
  })

  it('lets another version of the same play carry it — its case ignored, as the table compares names', () => {
    expect(dayContextHolder(list, { name: 'PLAY-1', day_context: 'TREND' }, null)).toBeNull()
    expect(dayContextHolder(list, { name: 'play-1', day_context: 'TREND' }, null)).toBeNull()
  })

  it('never counts the version being saved, a retired one, or no mark asked for', () => {
    expect(dayContextHolder(list, { name: 'PLAY-9', day_context: 'TREND' }, 'p1v1')).toBeNull()
    expect(dayContextHolder(list, { name: 'PLAY-2', day_context: 'RANGE' }, null)).toBeNull()
    expect(dayContextHolder(list, { name: 'T-3ID', day_context: null }, null)).toBeNull()
  })
})
