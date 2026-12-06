import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Resource } from '../../app/useResource.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import type { ClockNoticeAnswer } from '../clock-notice/index.ts'
import type { ConverterView } from './convert.ts'
import { ConverterFields } from './Converter.tsx'
import { DayClockColumn } from './DayClockColumn.tsx'

/**
 * **The converter, drawn** (CLOCK-1 AMENDMENT A, D-1169) — static markup (D-034): the two fields always there, left to right
 * in either language, the present minute as each placeholder; the day mark under the converted time; the × only while
 * something is typed; the face's stale mark; "not known" where no offset is. And the guard that it reads the clock's own
 * reading: drawn in the column beside the face, its broker placeholder IS the face's minute — one reading, one tick.
 */
const EMPTY: ConverterView = { local: '', broker: '', day: null, known: true }
const PRESENT = { local: '11:39', broker: '10:09' } as const
const ACCOUNT = '0f6f3c3e-1d1d-4c4c-9a9a-111111111111'

const inLanguage = (language: 'en' | 'fa', node: ReactNode): string =>
  renderToStaticMarkup(createElement(LanguageContext.Provider, { value: language }, node))
const fields = (view: ConverterView, { language = 'en', present = PRESENT, stale = null }: {
  language?: 'en' | 'fa'; present?: { local: string | null; broker: string | null }; stale?: string | null
} = {}): string => inLanguage(language, createElement(ConverterFields, { view, present, stale, onType: () => undefined, onClear: () => undefined }))
const inputOf = (html: string, side: string): string => new RegExp(`<input[^>]*data-converter-field="${side}"[^>]*>`).exec(html)?.[0] ?? ''

describe('the two fields, always there', () => {
  it('«محلی» and «بروکر», digits left to right, empty, the present minute as each placeholder — no ×, no mark', () => {
    for (const language of ['en', 'fa'] as const) {
      const html = fields(EMPTY, { language })
      for (const side of ['local', 'broker']) {
        expect(inputOf(html, side)).toContain('dir="ltr"')
        expect(inputOf(html, side)).toMatch(/inputmode="numeric"/i)
        expect(inputOf(html, side)).toContain('value=""')
      }
      expect(inputOf(html, 'local')).toContain('placeholder="11:39"')
      expect(inputOf(html, 'broker')).toContain('placeholder="10:09"')
      expect(html).not.toContain('data-converter-clear')
      expect(html).not.toContain('data-converter-day')
    }
    expect(fields(EMPTY)).toMatch(/Local<input[^>]*data-converter-field="local"/)
    expect(fields(EMPTY, { language: 'fa' })).toMatch(/محلی<input[^>]*data-converter-field="local"/)
    expect(fields(EMPTY, { language: 'fa' })).toMatch(/بروکر<input[^>]*data-converter-field="broker"/)
  })

  it('typed: both values, «روز قبل» under the converted time, and the × to clear', () => {
    const view: ConverterView = { local: '00:30', broker: '23:00', day: { side: 'broker', step: -1 }, known: true }
    const html = fields(view)
    expect(inputOf(html, 'local')).toContain('value="00:30"')
    expect(inputOf(html, 'broker')).toContain('value="23:00"')
    expect(html).toMatch(/data-converter-field="broker"[^>]*\/><\/label><span[^>]*data-converter-day="previous">previous day<\/span>/)
    expect(html).toMatch(/<button[^>]*aria-label="Clear"[^>]*data-converter-clear/)
    expect(fields(view, { language: 'fa' })).toContain('>روز قبل</span>')
    expect(fields({ ...view, day: { side: 'local', step: 1 } }, { language: 'fa' })).toContain('data-converter-day="next">روز بعد</span>')
  })

  it('carries the face’s stale mark: «· measured {day}» — the same words', () => {
    expect(fields(EMPTY, { stale: '2026-11-27' })).toContain('data-converter-stale="2026-11-27">measured <bdi dir="ltr">2026-11-27</bdi></p>')
    expect(fields(EMPTY, { stale: '2026-11-27', language: 'fa' })).toContain('>اندازه‌گیری <bdi dir="ltr">2026-11-27</bdi></p>')
  })

  it('with no offset known, says so — the broker’s field has no minute to offer', () => {
    const html = fields({ ...EMPTY, known: false }, { present: { local: '11:39', broker: null } })
    expect(html).toContain('data-converter="unknown"')
    expect(html).toContain('data-converter-unknown')
    expect(inputOf(html, 'broker')).not.toContain('placeholder')
    expect(fields(EMPTY)).not.toContain('data-converter-unknown')
  })
})

describe('in the column: one reading for the face and the converter', () => {
  const notice = (clock: ClockNoticeAnswer['clock']): Resource<ClockNoticeAnswer> =>
    ({ data: { changes: [], clock }, error: null, loading: false, reload: () => undefined })
  const column = (clock: ClockNoticeAnswer['clock']): string =>
    inLanguage('en', createElement(DayClockColumn, { accountId: ACCOUNT, notice: notice(clock), lastRead: createElement('p', { 'data-last-read': '' }) }))

  it('stands under the last read, and its broker placeholder is the face’s minute', () => {
    const html = column({ account_id: ACCOUNT, state: 'stored', broker: 'Test Broker', offset_minutes: 120, measured_day: '2026-11-26' })
    expect(html.indexOf('data-day-clock')).toBeLessThan(html.indexOf('data-last-read'))
    expect(html.indexOf('data-last-read')).toBeLessThan(html.indexOf('data-converter='))
    const face = /data-clock-time="(\d\d:\d\d)"/.exec(html)?.[1]
    expect(face).toBeDefined()
    expect(inputOf(html, 'broker')).toContain(`placeholder="${face ?? ''}"`)
  })

  it('where the face shows his own clock, the converter says the offset is not known', () => {
    const html = column({ account_id: ACCOUNT, state: 'no-login' })
    expect(html).toContain('data-day-clock="local"')
    expect(html).toContain('data-converter="unknown"')
  })

  it('draws nothing of either before the answer is in hand — the last read alone', () => {
    const html = inLanguage('en', createElement(DayClockColumn, {
      accountId: ACCOUNT, notice: { data: null, error: null, loading: true, reload: () => undefined }, lastRead: createElement('p', { 'data-last-read': '' }),
    }))
    expect(html).toBe('<p data-last-read=""></p>')
  })
})
