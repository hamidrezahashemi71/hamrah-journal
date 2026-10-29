import { describe, expect, it } from 'vitest'

import { BALANCE_STORAGE_KEY } from '../journal/balanceShown.ts'
import { DAY_STATUS_STORAGE_KEY, readDayStatusOpen, writeDayStatusOpen } from './dayStatusOpen.ts'

/** «وضعیت روز» folded or open (UX-6A item 1, D-809), remembered per browser. Pure: no DOM below. */
const reading = (value: string | null) => () => ({ getItem: () => value })

describe('the stored fold', () => {
  it('reads what he chose', () => {
    expect(readDayStatusOpen(reading('folded'))).toBe(false)
    expect(readDayStatusOpen(reading('open'))).toBe(true)
  })

  it('is open on a fresh browser, or with something it does not recognise', () => {
    expect(readDayStatusOpen(reading(null))).toBe(true)
    expect(readDayStatusOpen(reading('false'))).toBe(true)
  })

  it('is open rather than failing when storage cannot be touched at all', () => {
    expect(readDayStatusOpen(() => { throw new Error('blocked') })).toBe(true)
  })
})

describe('writing the fold', () => {
  it('writes the key it owns, and only that one', () => {
    const written: { key: string; value: string }[] = []
    const storage = () => ({ setItem: (key: string, value: string) => written.push({ key, value }) })
    expect(writeDayStatusOpen(storage, false)).toBe(true)
    expect(writeDayStatusOpen(storage, true)).toBe(true)
    expect(written).toEqual([{ key: DAY_STATUS_STORAGE_KEY, value: 'folded' }, { key: DAY_STATUS_STORAGE_KEY, value: 'open' }])
    expect(DAY_STATUS_STORAGE_KEY).not.toBe(BALANCE_STORAGE_KEY)
  })

  it('reports a write the browser refused', () => {
    expect(writeDayStatusOpen(() => ({ setItem: () => { throw new Error('quota') } }), false)).toBe(false)
  })
})
