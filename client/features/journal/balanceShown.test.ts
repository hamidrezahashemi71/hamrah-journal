import { describe, expect, it } from 'vitest'

import { SIDEBAR_STORAGE_KEY } from '../../app/sidebar/sidebarShown.ts'
import { BALANCE_STORAGE_KEY, readBalanceShown, writeBalanceShown } from './balanceShown.ts'

/** The balance tile's eye (FIELD-1A item 4, D-576), remembered per browser. Pure: no DOM below. */
const reading = (value: string | null) => () => ({ getItem: () => value })

describe('the stored balance choice', () => {
  it('reads what he chose', () => {
    expect(readBalanceShown(reading('hidden'))).toBe(false)
    expect(readBalanceShown(reading('shown'))).toBe(true)
  })

  it('is shown when nothing is stored, or something it does not recognise', () => {
    expect(readBalanceShown(reading(null))).toBe(true)
    expect(readBalanceShown(reading('false'))).toBe(true)
  })

  it('is shown rather than failing when storage cannot be touched at all', () => {
    expect(
      readBalanceShown(() => {
        throw new Error('blocked')
      }),
    ).toBe(true)
  })
})

describe('writing the balance choice', () => {
  it('writes the key it owns, and only that one', () => {
    const written: { key: string; value: string }[] = []
    const storage = () => ({ setItem: (key: string, value: string) => written.push({ key, value }) })
    expect(writeBalanceShown(storage, false)).toBe(true)
    expect(writeBalanceShown(storage, true)).toBe(true)
    expect(written).toEqual([
      { key: BALANCE_STORAGE_KEY, value: 'hidden' },
      { key: BALANCE_STORAGE_KEY, value: 'shown' },
    ])
    expect(BALANCE_STORAGE_KEY).not.toBe(SIDEBAR_STORAGE_KEY)
  })

  it('reports a write the browser refused', () => {
    expect(
      writeBalanceShown(() => ({
        setItem: () => {
          throw new Error('quota')
        },
      }), false),
    ).toBe(false)
  })
})
