import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { brokerMidnight } from '../../../../shared/broker-day.ts'
import type { InboxReady, InboxView } from '../../../../shared/scan/inbox.ts'
import type { BlockFacts } from '../../../../shared/scan/plan-block-seed.ts'
import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import type { CardRowProps } from '../../cards/index.ts'
import { InboxLines } from './InboxStatus.tsx'
import { readyAnswer } from './readyAnswer.ts'
import { ReadyFile } from './ReadyRows.tsx'

/**
 * **A ready file as the page takes it, and the folder's line in Settings** (SCAN-2, D-1271; static markup, D-034). Red-proofs, this
 * file alone: the age counted from this page's clock; «باز کردن در فرم» open while paused.
 */
vi.mock('../../../design/Toast.tsx', async (original) => ({ ...(await original<object>()), useToast: () => () => undefined }))
const FACTS: BlockFacts = {
  instruments: [{ symbol: 'XAUUSD', price_scale: 100, lot_step: 1 }], setups: [],
  brokerNow: brokerMidnight('2026-12-23') + 36_000, login: '12345678', seenAt: '2026-12-23T08:00:00.000Z',
}
const FILE = 'plan-20261223-095900-XAUUSD.txt'
const block = (...more: string[]): string => ['HAMRAH-PLAN 2', 'login: 12345678', 'symbol: XAUUSD', 'side: LONG', 'entry: 3611.00', 'stop: 3606.60', 'read_written_broker: 2026-12-23 09:50:00', ...more, 'END'].join('\n')
const ready = (text = block()): InboxReady => ({ file_name: FILE, text, age_seconds: 41, seen_at: '2026-12-23T07:50:41.000Z' })

describe('a ready file', () => {
  it('opens with the paste’s own values, its file named, and its row’s age and first read — not this page’s', () => {
    expect(readyAnswer(ready(block('expiry_broker: 2026-12-23 11:30:00', 'lots: 0.10')), FACTS)).toMatchObject({
      ok: true,
      seed: {
        symbol: 'XAUUSD', entry_price_scaled: 361_100, plan_expiry_broker_minute: 690, outsideTerms: { lots: { total: 10, first: null }, expiryDay: '2026-12-23', brokerOffsetSeconds: 7_200 },
        outside: { source: 'PLAN_FILE', format_version: 2, inbox_file: FILE, age_seconds: 41, seen_at: '2026-12-23T07:50:41.000Z' },
      },
    })
  })

  it('says its refusal when a fact of the page refuses it; and is nothing when it holds no block', () => {
    expect(readyAnswer(ready(block('expiry_broker: 2026-12-23 09:59:00')), FACTS)).toMatchObject({ ok: false, refusal: { why: { why: 'PASSED' } } })
    expect(readyAnswer(ready('good morning'), FACTS)).toBeNull()
  })
})

const Row = ({ seed, slots }: CardRowProps): ReactNode => createElement('article', { 'data-shut': slots.shut }, slots.title, '|', seed.symbol, '|', slots.facts, '|', slots.presses)
const draw = (text: string, paused: string | null = null, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(ReadyFile, { accountId: 'a', day: '2026-12-23', setups: [], facts: FACTS, paused, Row, onForm: () => undefined, file: ready(text), onAside: () => undefined })))
const textOf = (markup: string): string => markup.replaceAll(/<[^>]+>/g, '')

describe('its row', () => {
  it('hands the plan’s row its title, its play and expiry on the broker’s clock, and the two other presses', () => {
    expect(textOf(draw(block('expiry_broker: 2026-12-23 11:30:00')))).toBe('پلن آماده از چت|XAUUSD|Main · انقضا 11:30 بروکر|باز کردن در فرمکنار گذاشتن')
    expect(textOf(draw(block(), null, 'en'))).toBe('Plan ready from the chat|XAUUSD|Main · no expiry|Open in the formSet aside')
  })

  it('while no new plan may be made: the form’s press is shut too, «کنار گذاشتن» is not', () => {
    const markup = draw(block(), 'paused')
    expect(markup).toContain('data-shut="paused"')
    expect(/<button[^>]*data-ready-form[^>]*>/.exec(markup)?.[0]).toContain('aria-disabled="true"')
    expect(/<button[^>]*data-ready-aside[^>]*>/.exec(markup)?.[0]).not.toContain('disabled')
    expect(/<button[^>]*data-ready-form[^>]*>/.exec(draw(block()))?.[0]).toContain('aria-disabled="false"')
  })

  it('one the page’s facts refuse says why, and can be set aside', () => {
    const markup = draw(block().replace('XAUUSD', 'GER40'))
    expect(textOf(markup)).toContain('بلوک خوانده نشد — ')
    expect(markup).toContain('data-ready-aside')
    expect(markup).not.toContain('data-ready-form')
  })
})

describe('the folder’s line in Settings', () => {
  const VIEW: InboxView = { on: true, clock: true, too_full: false, counts: { ready: 2, taken: 1, refused: 3 }, refused: { file_name: FILE, refusal: 'line 9: x' }, ready: [], more: 0 }
  const lines = (view: InboxView, login: string | null = '12345678', language: Language = 'fa'): string[] =>
    [...renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(InboxLines, { view, folder: 'C:\\x', login }))).matchAll(/data-inbox="[^"]*">(.*?)<\/p>/g)].map((match) => textOf(match[1] ?? ''))

  it('says the folder, today’s counts and the newest refusal', () => {
    expect(lines(VIEW)).toEqual(['پوشه: C:\\x · امروز: 2 آماده، 1 گرفته‌شده، 3 ردشده', `آخرین ردشده: ${FILE} — line 9: x`])
    expect(renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(InboxLines, { view: VIEW, folder: 'C:\\x', login: '1' }))), 'a refusal kept in its own direction').toContain('<bdi dir="auto">line 9: x</bdi>')
    expect(lines(VIEW, '1', 'en')[0]).toBe('Folder: C:\\x · today: 2 ready, 1 taken, 3 refused')
  })

  it('says why nothing is read: too many files, no clock today, no login — and nothing with the door shut', () => {
    expect(lines({ ...VIEW, too_full: true, refused: null })[0]).toBe('پوشهٔ پلن آماده بیش از 500 فایل دارد، پس هیچ فایلی خوانده نمی‌شود — فایل‌های قدیمی را جابه‌جا کنید.')
    expect(lines({ ...VIEW, clock: false, refused: null })).toEqual(['ساعت بروکر امروز هنوز سنجیده نشده، پس هنوز هیچ فایل پلنی خوانده نمی‌شود.'])
    expect(lines(VIEW, null)).toEqual(['این حساب هنوز لاگین متاتریدر ندارد، پس هیچ فایل پلنی مال آن نیست.'])
    expect(lines({ ...VIEW, on: false })).toEqual([])
  })
})
