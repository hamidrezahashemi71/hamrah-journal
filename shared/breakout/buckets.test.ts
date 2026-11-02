import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { NEWS_BLOCK_MINUTES } from '../news/calendar.ts'
import { ROOT } from '../source-files.ts'
import { BREAKOUT_APPROACHES, BREAKOUT_SESSIONS } from '../schemas/breakout.ts'
import { BREAKOUT_BUCKETS, BREAKOUT_DIMENSIONS, BUCKET_KEYS, bucketOf, type BucketFigures } from './buckets.ts'
import { BREAKOUT_RULES } from './rules.ts'

/**
 * **BRK-3's buckets are BRK-1's and BRK-2's definitions, never copies** (STATS-1B, D-907): the room edge IS BRK-2's
 * follow-through mark, the news edge IS SIG-A's block, approach and session ARE BRK-1's ids — by identity, so a change
 * there changes the bucket — and each edge falls where the brief puts it.
 */
const NONE: BucketFigures = { compression_bp: null, touch_count: null, approach: null, session: null, room_r_hundredths: null, news_minutes: null }
const of = (figures: Partial<BucketFigures>) => ({ ...NONE, ...figures })

describe('BRK-3 buckets', () => {
  it('take their edges from BRK-1, BRK-2 and SIG-A by identity — and hold no copy of them', () => {
    expect(BREAKOUT_BUCKETS.roomR).toBe(BREAKOUT_RULES.outcome.followR)
    expect(BREAKOUT_BUCKETS.newsMinutes).toBe(NEWS_BLOCK_MINUTES)
    expect(BUCKET_KEYS.approach).toBe(BREAKOUT_APPROACHES)
    expect(BUCKET_KEYS.session).toBe(BREAKOUT_SESSIONS)
    // a number has no identity: a copied 15 or 1.5R would pass the line above, so the file is read for one
    const code = readFileSync(join(ROOT, 'shared/breakout/buckets.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code.match(/\b(15|150|1\.5)\b|num:\s*\d|['"](SPIKE|ASIA)['"]/g) ?? []).toEqual([])
  })

  it('cut compression at 0.60 and 0.80 of ATR, both edges inside the middle bucket', () => {
    expect([5_999, 6_000, 8_000, 8_001].map((bp) => bucketOf('compression', of({ compression_bp: bp })))).toEqual(['TIGHT', 'MID', 'MID', 'LOOSE'])
  })

  it('count touches 0 / 1 / 2 / 3+ — a level never visited is its own cell', () => {
    expect([0, 1, 2, 3, 9].map((n) => bucketOf('touches', of({ touch_count: n })))).toEqual(['0', '1', '2', '3+', '3+'])
  })

  it('cut room at BRK-2’s 1.5R, and news at SIG-A’s 15 minutes either side', () => {
    const { followR } = BREAKOUT_RULES.outcome
    const edge = BREAKOUT_BUCKETS.roomEdgeHundredths
    expect(edge * followR.den).toBe(followR.num * 100) // the words' edge is the mark exactly — never a rounded one
    expect([edge - 1, edge].map((room) => bucketOf('room', of({ room_r_hundredths: room })))).toEqual(['SHORT', 'ROOM'])
    expect([-15, -14, 0, 14, 15].map((minutes) => bucketOf('news', of({ news_minutes: minutes })))).toEqual(['FAR', 'NEAR', 'NEAR', 'NEAR', 'FAR'])
  })

  it('keep BRK-1’s own ids, and say nothing it could not read', () => {
    expect(bucketOf('approach', of({ approach: 'SPIKE' }))).toBe('SPIKE')
    expect(bucketOf('session', of({ session: 'NY_OPEN' }))).toBe('NY_OPEN')
    for (const dimension of BREAKOUT_DIMENSIONS) expect(bucketOf(dimension, NONE)).toBeNull()
  })
})
