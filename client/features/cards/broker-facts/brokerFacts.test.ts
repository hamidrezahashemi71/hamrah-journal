import { describe, expect, it } from 'vitest'

import { brokerClockText, brokerStampText, hasBrokerFacts } from './brokerFacts.ts'

describe('the broker’s facts on a card', () => {
  it('shows the broker’s time alone on the card’s own day', () => {
    // DEAL:341997839 — broker 11:35:33, filed under his 2026-10-06 at 12:05.
    expect(brokerClockText('2026-10-06T11:35:33', '2026-10-06')).toBe('11:35:33')
  })

  it('names the broker’s date when it is not the card’s day', () => {
    expect(brokerClockText('2026-10-05T23:50:00', '2026-10-06')).toBe('2026-10-05 23:50:00')
  })

  it('never names the date while a random simulator day is veiled (WRAP-3-LIVE item 00)', () => {
    expect(brokerClockText('2026-10-05T23:50:00', '2026-10-06', 'veiled')).toBe('23:50:00')
  })

  it('reads the whole stamp for the form, with nothing converted', () => {
    expect(brokerStampText('2026-10-06T11:35:33')).toBe('2026-10-06 11:35:33')
  })

  it.each([
    ['a hand-written card', { commission_minor: null, swap_minor: null, mt5_broker_time: null }, false],
    ['a seed with none of the three', {}, false],
    ['nothing at all', undefined, false],
    ['a filled card whose swap is a real zero', { commission_minor: -7, swap_minor: 0, mt5_broker_time: null }, true],
  ])('has something to show for %s: %s', (_label, facts, expected) => {
    expect(hasBrokerFacts(facts)).toBe(expected)
  })
})
