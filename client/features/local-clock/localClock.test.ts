import { describe, expect, it } from 'vitest'

import { LOCAL_CLOCK_STORAGE_KEY, readLocalClock, writeLocalClock, zoneNameOf } from './localClock.ts'

const store = (value: string | null) => () => ({ getItem: () => value, setItem: () => undefined })
const broken = () => { throw new Error('storage refused') }

describe('his clock beside the broker’s (WRAP-3-LIVE item 2)', () => {
  it('is on unless he turned it off — and on when the browser refuses storage', () => {
    expect(readLocalClock(store(null))).toBe('shown')
    expect(readLocalClock(store('hidden'))).toBe('hidden')
    expect(readLocalClock(store('anything'))).toBe('shown')
    expect(readLocalClock(broken)).toBe('shown')
  })

  it('writes his choice under its own key, and says when the browser refused it', () => {
    const written: [string, string][] = []
    expect(writeLocalClock('hidden', () => ({ getItem: () => null, setItem: (key, value) => { written.push([key, value]) } }))).toBe(true)
    expect(written).toEqual([[LOCAL_CLOCK_STORAGE_KEY, 'hidden']])
    expect(writeLocalClock('shown', broken)).toBe(false)
  })

  it('names Tehran only in Tehran’s zone', () => {
    expect(zoneNameOf('Asia/Tehran')).toBe('tehran')
    expect(zoneNameOf('Europe/Berlin')).toBe('local')
    expect(zoneNameOf(undefined)).toBe('local')
  })
})
