import { describe, expect, it } from 'vitest'

import { FEED_STORAGE_KEY, readFeedOpen, writeFeedOpen } from './feedOpen.ts'

/**
 * **The feed's fold, remembered** (FIELD-1G, D-625) — its room is `side-column/fits.test.ts`'s since FIELD-3. Red-proof,
 * run against this file alone: a refused storage read taken as folded.
 */
describe('the fold, per browser', () => {
  const store = (held: Record<string, string> = {}) => ({
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, value: string) => { held[key] = value },
    held,
  })

  it('is open by default and after anything unknown; folded once written so', () => {
    expect(readFeedOpen(() => store())).toBe(true)
    expect(readFeedOpen(() => store({ [FEED_STORAGE_KEY]: 'banana' }))).toBe(true)
    const kept = store()
    expect(writeFeedOpen(() => kept, false)).toBe(true)
    expect(kept.held[FEED_STORAGE_KEY]).toBe('folded')
    expect(readFeedOpen(() => kept)).toBe(false)
  })

  it('is open when the browser refuses the read, and says so when it refuses the write', () => {
    const refused = () => { throw new Error('blocked') }
    expect(readFeedOpen(refused)).toBe(true)
    expect(writeFeedOpen(refused, false)).toBe(false)
  })
})
