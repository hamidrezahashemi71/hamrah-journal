import { describe, expect, it } from 'vitest'

import { recordedCosts } from './trade-costs.ts'

const card = (commission_minor: number | null, swap_minor: number | null) => ({ commission_minor, swap_minor })

describe('recordedCosts — what the broker charged, as far as it was recorded (D-1018)', () => {
  it('adds the trade’s own to each close’s', () => {
    expect(recordedCosts(card(-70, -12), [card(-35, -3), card(-35, 0)])).toEqual({ commission_minor: -140, swap_minor: -15 })
  })

  it('nothing recorded anywhere is null, never 0', () => {
    expect(recordedCosts(card(null, null), [card(null, null)])).toEqual({ commission_minor: null, swap_minor: null })
    expect(recordedCosts(card(null, null), [])).toEqual({ commission_minor: null, swap_minor: null })
  })

  it('a recorded 0 stays a 0 — the broker said it charged nothing', () => {
    expect(recordedCosts(card(0, 0), [])).toEqual({ commission_minor: 0, swap_minor: 0 })
  })

  it('a synced trade settled by a typed result: the entry’s costs alone', () => {
    expect(recordedCosts(card(-70, -12), [card(null, null)])).toEqual({ commission_minor: -70, swap_minor: -12 })
  })

  it('a typed trade with synced results: the exit’s costs alone', () => {
    expect(recordedCosts(card(null, null), [card(-35, -3)])).toEqual({ commission_minor: -35, swap_minor: -3 })
  })

  it('each column stands alone: a swap recorded with no commission', () => {
    expect(recordedCosts(card(null, -12), [])).toEqual({ commission_minor: null, swap_minor: -12 })
  })
})
