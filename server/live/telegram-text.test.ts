import { createElement, Fragment } from 'react'
import { describe, expect, it } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { languageOf, LRI, PDI, plainText, telegramLine } from './telegram-text.ts'

/** Telegram's line is the day view's sentence as plain text (WRAP-2 item 1, D-564). */
const r22: AlertEvent = {
  id: 'a1', account_id: 'acc', rule: 'R22', level: 2, subject: 'NEWS:1', step: 15, broker_day: '2026-10-15',
  // His clock is 30 minutes ahead of the broker's here: 16:00 his time is 15:30 the broker's.
  broker_time: '2026-10-15T15:15:00', day: '2026-10-15', occurred_at: '2026-10-15T15:45:00+03:30',
  measured: { currency: 'USD', event: 'CPI m/m', at_broker_unix: Date.parse('2026-10-15T15:30:00Z') / 1000 },
}

describe('plainText', () => {
  it('joins a sentence’s parts, isolates a <bdi dir="ltr"> and keeps a <strong>’s text', () => {
    const node = createElement(Fragment, null, 'a ', createElement('bdi', { dir: 'ltr' }, '1.00'), ' b ', createElement('strong', null, '3'), null, false, 7)
    expect(plainText(node)).toBe(`a ${LRI}1.00${PDI} b 37`)
  })
})

describe('telegramLine', () => {
  it('says R22 in English, his time first and the broker’s beside it', () => {
    expect(telegramLine(r22, 'en', 'USD')).toBe('R22 USD CPI m/m in 15 min — at 16:00 your time (15:30 broker time).')
  })

  it('says R22 in Farsi with every figure isolated', () => {
    expect(telegramLine(r22, 'fa', 'USD')).toBe(`R22 ${LRI}USD CPI m/m${PDI} تا ${LRI}15${PDI} دقیقهٔ دیگر — ساعت ${LRI}16:00${PDI} به وقت شما (${LRI}15:30${PDI} ساعت بروکر).`)
  })

  it('still names a rule it has no sentence for', () => {
    expect(telegramLine({ ...r22, rule: 'R99' }, 'en', 'USD')).toContain('R99')
  })
})

describe('languageOf', () => {
  it('is his choice, or the app’s for «زبان فعلی اپ»', () => {
    expect(languageOf('en', () => 'fa')).toBe('en')
    expect(languageOf('fa', () => 'en')).toBe('fa')
    expect(languageOf('app', () => 'en')).toBe('en')
  })
})
