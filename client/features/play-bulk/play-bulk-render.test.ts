import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { type BulkReason, type BulkRow, type LastBulk, type PlayBulkPreview, PlayBulkPreviewSchema } from '../../../shared/schemas/play-bulk.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { LastChangeLine } from './LastChangeLine.tsx'
import { PreviewList } from './PreviewList.tsx'

/**
 * **The bulk dialog's two lists, drawn** (SETUP-BULK-1, D-1190) — static markup (D-034): every card by its code, the ones he did not
 * paste with what brought them, every reason in words in both languages; the last change with its «واگرد», or what holds it.
 * Red-proofs, this file alone: the pulled-in section not drawn; a held undo that still offers the press.
 */
const SETUPS = [{ id: 'fade', name: 'FADE', version: '1.0' }, { id: 'trend', name: 'TREND', version: '2.1' }] as unknown as readonly Setup[]
const draw = (node: ReactNode, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, node))
const textOf = (html: string): string => html.replace(/<[^>]*>/g, '').replaceAll('&quot;', '"').replaceAll('&#x27;', '’')

const row = (id: number, ref: string, over: Partial<BulkRow> = {}): BulkRow => ({
  card_id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, ref, kind: 'TRADE', day: '2026-11-23', occurred_at: '2026-11-23T12:55:00+03:30',
  symbol: 'XAUUSD', direction: 'SHORT', from: 'trend', why: null, ...over,
})
const preview = (over: Partial<PlayBulkPreview> = {}): PlayBulkPreview => PlayBulkPreviewSchema.parse({
  account: 'Alpari', read: 2, found: 2, blocked: null, changing: [[row(1, 'T-AAAAA'), row(2, 'P-BBBBB', { kind: 'PLAN' })]],
  pulled: [row(3, 'T-CCCCC', { from: null, why: { by: 'leg', ref: 'T-AAAAA', leg: 3, follows: true } }), row(4, 'P-DDDDD', { kind: 'PLAN', why: { by: 'plan', ref: 'T-CCCCC' } })],
  unchanged: [], already: [], counts: { cards: 4, trades: 2, plans: 2 }, expect: { setup_id: 'fade', written: [], changing: [] }, after_close: 2,
  older: { made_at: '2026-12-02T10:58:00+03:30', cards: 4 }, off_list: true, last: null, ...over,
})
const list = (over: Partial<PlayBulkPreview> = {}, target: string | null = 'fade', language: Language = 'fa'): string =>
  draw(createElement(PreviewList, { preview: preview(over), target, setups: SETUPS }), language)
const section = (html: string, name: string): string => (html.split(`data-bulk-section="${name}"`)[1] ?? '').split('</section>')[0] ?? ''

describe('the preview', () => {
  it('draws what he did not paste first, each card with what brought it, then what he pasted', () => {
    const html = list()
    expect(html.indexOf('data-bulk-section="pulled"')).toBeLessThan(html.indexOf('data-bulk-section="changing"'))
    expect([...section(html, 'pulled').matchAll(/data-bulk-row="([^"]+)"/g)].map((match) => match[1])).toEqual(['T-CCCCC', 'P-DDDDD'])
    expect(textOf(section(html, 'pulled'))).toContain('پایهٔ 3 پوزیشن T-AAAAA — از پایهٔ 1 پیروی می‌کند')
    expect(textOf(section(html, 'pulled'))).toContain('پلن T-CCCCC')
    expect([...section(html, 'changing').matchAll(/data-bulk-row="([^"]+)"/g)].map((match) => match[1])).toEqual(['T-AAAAA', 'P-BBBBB'])
    expect(section(html, 'changing')).toContain('TREND v2.1')
    expect(section(html, 'changing')).toContain('FADE v1.0')
  })

  it('says the counts, how the trades will be read, that the play is younger and off the list — and the empty lists by their 0', () => {
    const html = list({}, 'fade', 'en')
    const text = textOf(html)
    expect(text).toContain('2 codes · 2 found · 4 cards move to FADE v1.0 (2 trades, 2 plans)')
    expect(text).toContain('2 closed trades will read')
    expect(text).toContain('FADE v1.0 was made on 2026-12-02; 4 cards are older than it.')
    expect(html).toContain('data-play-bulk="off-list"')
    expect(text).toContain('Not changed (0) · Already on FADE v1.0 (0)')
    const quiet = list({ after_close: 0, older: null, off_list: false })
    for (const name of ['after-close', 'older', 'off-list']) expect(quiet).not.toContain(`data-play-bulk="${name}"`)
  })

  it('says one thing in the singular, in English', () => {
    const text = textOf(list({ read: 1, found: 1, counts: { cards: 1, trades: 1, plans: 0 }, after_close: 1, older: { made_at: '2026-12-02T10:58:00+03:30', cards: 1 } }, 'fade', 'en'))
    expect(text).toContain('1 code · 1 found · 1 card moves to FADE v1.0 (1 trade, 0 plans)')
    expect(text).toContain('1 card is older than it.')
  })

  it('before a play is pressed says only what was read, found and refused — nothing moves', () => {
    const html = list({ unchanged: [{ ref: 'T-EEEEE', reason: { code: 'BINNED' }, row: null }], changing: [], pulled: [] }, null, 'en')
    expect(textOf(html)).toContain('2 codes · 2 found')
    expect(textOf(html)).not.toContain('move to')
    expect(section(html, 'unchanged')).toContain('T-EEEEE')
  })

  it('gives every reason in words, in both languages, with the cards of no code on one line', () => {
    const reasons: readonly BulkReason[] = [
      { code: 'OTHER_ACCOUNT', account: 'Cup' }, { code: 'NO_PLAY', kind: 'NOTE' }, { code: 'BINNED' }, { code: 'BINNED_MEMBER', ref: 'T-ZZZZZ' }, { code: 'NO_TRADE' },
      { code: 'OPEN' }, { code: 'ORDER' }, { code: 'CHECKLIST', setup_id: 'trend' }, { code: 'TWIN' }, { code: 'GROUP', ref: 'T-ZZZZZ' },
    ]
    const unchanged = [{ ref: 'T-00001', reason: { code: 'NOT_FOUND' as const }, row: null }, { ref: 'T-00002', reason: { code: 'NOT_FOUND' as const }, row: null },
      ...reasons.map((reason, index) => ({ ref: `T-1000${String(index)}`, reason, row: row(10 + index, `T-1000${String(index)}`) }))]
    const said = (language: Language): readonly string[] =>
      [...section(list({ unchanged }, 'fade', language), 'unchanged').matchAll(/<p class="[^"]*refused[^"]*">(.*?)<\/p>/g)].map((match) => textOf(match[1] ?? ''))
    for (const language of ['fa', 'en'] as const) {
      expect(new Set(said(language)).size, language).toBe(reasons.length + 1)
      for (const words of said(language)) expect(words, language).toMatch(/^✖ .{5,}/)
    }
    expect(textOf(section(list({ unchanged }), 'unchanged'))).toContain('T-00001, T-00002')
    // Each code is a piece of its own, so a narrow line never breaks one at its hyphen.
    expect(section(list({ unchanged }), 'unchanged')).toContain('<bdi dir="ltr">T-00001</bdi>, <bdi dir="ltr">T-00002</bdi>')
  })
})

describe('the last change', () => {
  const LAST: LastBulk = { batch_id: '0000000a-0000-4000-8000-000000000001', at: '2026-12-02T10:32:00.000Z', setup_id: 'fade', cards: 102, undone: false, refused: [] }
  const line = (over: Partial<LastBulk>): string => draw(createElement(LastChangeLine, { last: { ...LAST, ...over }, setups: SETUPS, takeBack: () => Promise.resolve() }))
  it('says how many went to which play and offers «واگرد»; held, it names the cards in place of the press; undone, it says so', () => {
    expect(textOf(line({}))).toContain('102 کارت به FADE v1.0')
    expect(line({})).toContain('data-play-bulk="undo"')
    const held = line({ refused: [{ ref: 'T-AAAAA', why: 'CHANGED' }, { ref: 'P-BBBBB', why: 'CHANGED' }] })
    expect(textOf(held)).toContain('پلی این کارت‌ها از آن پس عوض شده: T-AAAAA, P-BBBBB')
    expect(held).not.toContain('data-play-bulk="undo"')
    expect(line({ undone: true })).not.toContain('data-play-bulk="undo"')
    expect(textOf(line({ undone: true }))).toContain('برگردانده شد (102 کارت)')
  })
})
