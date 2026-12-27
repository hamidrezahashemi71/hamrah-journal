import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../../../../../shared/broker-day.ts'
import type { CardOutsideInput } from '../../../../../../shared/schemas/card-outside.ts'
import type { Language } from '../../../../../app/language.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import type { CardSeed } from '../../types.ts'
import type { LotsSaid } from './blockLots.ts'
import { ageNow, blockDraft, expiryMoved, expiryPassed, isDraftOfBlock } from './outsideForm.ts'
import { BlockLotsLine, OutsideLine } from './OutsideLine.tsx'

/** The lines of a plan form a block opened (SCAN-2, D-1267; R3, R4) — static markup (D-034) — and its draft's and its expiry's rules. */
const outside = (age: number | null): CardOutsideInput => ({
  source: 'PLAN_BLOCK', format_version: 2, block_sha256: 'a'.repeat(64), read_written_broker: age === null ? null : '2026-12-23 09:58:45', age_seconds: age, seen_at: '2026-12-23T08:00:00.000Z',
})
const SEEN = Date.parse('2026-12-23T08:00:00.000Z')
const html = (node: React.ReactElement, language: Language): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, node))
const line = (age: number | null, language: Language = 'en'): string => html(createElement(OutsideLine, { outside: outside(age), now: SEEN }), language)
const text = (markup: string): string => markup.replaceAll(/<[^>]+>/g, '')

describe('where the figures came from, and their age', () => {
  it('says the block, and the minutes since the market was read, on any form a block opened — and on no other', () => {
    expect(text(line(125))).toBe('These figures came from the chat’s block — check each one before you save.Built from a market read 2 min ago.')
    expect(html(createElement(OutsideLine, { outside: undefined, now: SEEN }), 'en')).toBe('')
  })

  it('warns past five minutes, not at them, in both languages; it shuts nothing', () => {
    expect(line(300)).toContain('data-outside-age="fresh"')
    expect(line(301)).toContain('data-outside-age="stale"')
    expect(text(line(1_500))).toContain('25 min ago — older than 5 min. Check the price against the market before you save.')
    expect(text(line(1_500, 'fa'))).toContain('از 5 دقیقه کهنه‌تر است. پیش از ذخیره قیمت را با بازار بسنجید.')
    expect(line(1_500, 'fa')).toContain('<bdi dir="ltr">25</bdi>')
    expect(line(1_500)).not.toMatch(/disabled|<button/)
  })

  it('says it is not known when it is not', () => {
    expect(text(line(null))).toContain('The read’s age is not known.')
    expect(line(null)).toContain('data-outside-age="unknown"')
    expect(text(line(null, 'fa'))).toContain('زمان خواندن بازار معلوم نیست.')
  })
})

describe('while the form stands open (his ruling 3)', () => {
  it('the read grows old with it, and says so; a clock set back never makes it younger, and an unknown age stays unknown', () => {
    expect(ageNow(outside(125), SEEN + 176_000)).toBe(301)
    expect(html(createElement(OutsideLine, { outside: outside(125), now: SEEN + 176_000 }), 'en')).toContain('data-outside-age="stale"')
    expect(ageNow(outside(125), SEEN - 60_000)).toBe(125)
    expect(ageNow(outside(null), SEEN + 176_000)).toBeNull()
  })

  it('an expiry that passed is said, and shuts nothing', () => {
    const drawn = html(createElement(OutsideLine, { outside: outside(125), now: SEEN, expired: true }), 'fa')
    expect(text(drawn)).toContain('زمان انقضای بلوک گذشته است. پلن هنوز ذخیره می‌شود — پیش از ارسال زمان تازه بنویسید.')
    expect(drawn).not.toMatch(/disabled|<button/)
    expect(line(125)).not.toContain('data-outside-expired')
  })

  it('it has passed from its own minute on the broker’s clock, while the box still says it', () => {
    const seed: CardSeed = { plan_expiry_broker_minute: 620, outsideTerms: { lots: null, expiryDay: '2026-12-23', brokerOffsetSeconds: 7_200 } }
    const at = (brokerMidnight('2026-12-23') + 620 * 60 - 7_200) * 1000
    expect(expiryPassed(seed, '10:20', at - 1_000)).toBe(false)
    expect(expiryPassed(seed, '10:20', at)).toBe(true)
    expect(expiryPassed(seed, '10:40', at)).toBe(false)
    expect(expiryPassed(undefined, '10:20', at)).toBe(false)
  })
})

describe('the lots’ line', () => {
  const said = (over: Partial<LotsSaid> = {}): LotsSaid => ({ block: [20], journal: 15, applied: 'JOURNAL', unused: null, ...over })
  const lots = (one: LotsSaid | null, language: Language = 'en'): string => text(html(createElement(BlockLotsLine, { said: one, priceScale: 100 }), language))

  it('shows both figures and whose is on the form', () => {
    expect(lots(said())).toBe('Block 0.20 · journal 0.15 · applied: the journal’s (lower)')
    expect(lots(said({ applied: 'BLOCK', journal: 40 }), 'fa')).toBe('بلوک 0.20 · ژورنال 0.40 · اعمال‌شده: بلوک')
    expect(lots(said({ block: [10, 12], applied: 'HIS' }))).toBe('Block 0.10 + 0.12 · journal 0.15 · applied: yours')
    expect(lots(said({ journal: null, applied: 'NONE' }))).toBe('Block 0.20 · journal — · applied: none')
  })

  it('names the second target it could not use, and says nothing when the block gave no lots and nothing was left out', () => {
    expect(lots(said({ unused: 360_220 }))).toBe('Block 0.20 · journal 0.15 · applied: the journal’s (lower) · Too small for two halves — one target (3602.20 not used)')
    expect(lots(said({ block: null, unused: 360_220 }))).toBe('Too small for two halves — one target (3602.20 not used)')
    expect(lots(said({ block: null }))).toBe('')
    expect(lots(null)).toBe('')
  })
})

describe('a kept draft', () => {
  it('is of the block that opened its form, and of no other — nor of none', () => {
    const kept = blockDraft(outside(1))
    expect(isDraftOfBlock(kept, 'a'.repeat(64))).toBe(true)
    expect(isDraftOfBlock(kept, 'b'.repeat(64))).toBe(false)
    expect(isDraftOfBlock({}, 'a'.repeat(64))).toBe(false)
    expect(isDraftOfBlock(kept, undefined)).toBe(false)
    expect(blockDraft(undefined)).toEqual({})
  })
})

describe('the block’s expiry at the save', () => {
  const seed: CardSeed = { plan_expiry_broker_minute: 1430, outsideTerms: { lots: null, expiryDay: '2026-12-23', brokerOffsetSeconds: 7_200 } }
  const next = (brokerMidnight('2026-12-24') + 60 - 7_200) * 1000 // a minute past the broker's midnight, UTC+2

  it('is refused once its broker day is over, while the box still says it', () => {
    expect(expiryMoved(seed, '23:50', next)).toBe(true)
    expect(expiryMoved(seed, '23:50', next - 120_000)).toBe(false)
  })

  it('is his once he writes another time or empties it, and nothing is asked without a block', () => {
    expect(expiryMoved(seed, '01:00', next)).toBe(false)
    expect(expiryMoved(seed, '', next)).toBe(false)
    expect(expiryMoved({ plan_expiry_broker_minute: 1430 }, '23:50', next)).toBe(false)
  })
})
