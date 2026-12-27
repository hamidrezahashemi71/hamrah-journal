import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { DoubtLook } from '../../../shared/executor/plan-orders.ts'
import type { GateRow } from '../../../shared/executor/send-gates.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { LIVE_FOR_MS, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DoubtAnswer } from './DoubtAnswer.tsx'
import { ExecutorLine } from './ExecutorLine.tsx'
import { PlanExecutorContext, type PlanExecutorView } from './PlanExecutorContext.tsx'
import { SendGateRows } from './PlanGateRows.tsx'
import { lineKeyOf, ticketDigits, turnedUpOf, twoLive, unwatchedOf, watchedAt } from './settleWatch.ts'

/**
 * **A send MetaTrader answered unclearly, on the page** (EXEC-SENT-1, D-1106; static markup, D-034 — the presses are the
 * route's tests, the journey e2e's). The doubt's line and the dialog's S7 row say the same thing, each with the two presses
 * under it; what settled an order is said with it; an adopted order says what the executor does not keep for it; two live
 * orders of a plan are a line.
 *
 * Red-proofed against this file alone, beside the cases that name theirs: the presses drawn under every ✖, or under none; the
 * presses left beside a card that holds the order; a watch that stops at a doubt, or at a not-placed row's order's end; a
 * baseline taken as news; an ended turn-up said; the key blind to an earlier send.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const PLAN = { id: '11111111-1111-4111-8111-000000000001', ref: 'P-VY1FE', symbol: 'XAUUSD' } as unknown as Card
/** His 2026-11-24: `wrns80gb`, refused 10031 at 13:06:21 broker (14:36:21 Tehran). */
const DOUBT: ExecutorOrder = {
  id: 'wrns80gb', account_id: 'a', plan_card_id: PLAN.id, login: 53_270_668, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_200,
  expires_broker: '2026-11-24T13:57:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null,
  cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
  ended_broker: '2026-11-24T13:06:21', ended_cause: null, expires_at: '2026-11-24T11:57:00.000Z', replaces: null, last_ack_n: 1,
  created_at: '2026-11-24T11:05:14.000Z', updated_at: '2026-11-24T11:06:21.000Z',
}
const SETTLED_AT = '2026-11-24T11:07:30.000Z' // 14:37 Tehran
const NOT_PLACED: ExecutorOrder = { ...DOUBT, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: SETTLED_AT }
const FOUND: ExecutorOrder = { ...DOUBT, status: 'PLACED', refusal: null, order_ticket: 'ORDER:405771851', ended_broker: null, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: SETTLED_AT }
const READ: DoubtLook = { read_at: '2026-11-24T11:06:40.000Z', held: null }
const HELD: DoubtLook = { read_at: '2026-11-24T11:06:40.000Z', held: { order: '405771851', card: 'P-AAAAA' } }

const view = (orders: readonly ExecutorOrder[]): PlanExecutorView => ({
  accountId: 'a', enabled: true, currency: 'USD', ordersOf: () => orders, readAt: Date.now(), sweepOf: () => null, handHoldOf: () => null, changed: () => undefined, replacing: new Set<string>(), setReplacing: () => undefined,
})
const html = (element: ReactElement, orders: readonly ExecutorOrder[] = [], language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PlanExecutorContext.Provider, { value: view(orders) }, element)))
const textOf = (markup: string): string => markup.replace(/<[^>]+>/g, '')
const line = (orders: readonly ExecutorOrder[], language: Language = 'fa'): string => html(createElement(ExecutorLine, { plan: PLAN, end: { closure: null, recorded: false, touchedLevel: null } }), orders, language)
const answerOf = (look: DoubtLook | null, place: 'line' | 'row' = 'line', language: Language = 'fa'): string =>
  html(createElement(DoubtAnswer, { order: 'wrns80gb', look, place, onSaid: () => undefined }), [], language)
const THERE = /<button(?=[^>]*data-doubt-there)(?=[^>]*aria-expanded="false")[^>]*>در متاتریدر هست<\/button>/
const NOT_THERE = /<button(?=[^>]*data-doubt-not-there)[^>]*>در متاتریدر نیست<\/button>/

describe('the card’s line — a doubt', () => {
  it('says what was refused, that it may have been placed, that the journal is looking and at which read — and holds the two presses', () => {
    const markup = line([DOUBT])
    expect(textOf(markup)).toContain('رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031) · 13:06 بروکر — شاید گذاشته شده باشد · ژورنال دنبالش می‌گردد (معامله‌ها از آن پس خوانده نشده)')
    expect(markup).toMatch(THERE)
    expect(markup).toMatch(NOT_THERE)
    expect(markup).not.toContain('data-doubt-ticket') // the number's field opens on his press
    expect(markup).toMatch(/<div[^>]*data-doubt-answer="wrns80gb" data-own-click="true"/) // a press that misses opens no card
    expect(markup).not.toContain('اگر در متاتریدر هست یا نیست، بگویید:') // the dialog's question: the line's presses say it
  })

  it('English, the source (O4)', () => {
    const markup = line([DOUBT], 'en')
    expect(textOf(markup)).toContain('Refused: MetaTrader had no connection to the broker’s server (code 10031) · 13:06 broker time — it may have been placed · the journal is looking for it (the deals are not read since)')
    expect(markup).toMatch(/data-doubt-there[^>]*>It is in MetaTrader</)
    expect(markup).toMatch(/data-doubt-not-there[^>]*>It is not in MetaTrader</)
  })

  it('a definite refusal, and any other state: no presses, today’s words', () => {
    const algo = line([{ ...DOUBT, retcode: 10_027 }])
    expect(textOf(algo)).toContain('رد شد: الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027) · 13:06 بروکر')
    for (const markup of [algo, line([NOT_PLACED]), line([FOUND]), line([{ ...DOUBT, status: 'SENT', refusal: null, retcode: null, ended_broker: null }])]) {
      expect(markup).not.toContain('data-doubt')
      expect(textOf(markup)).not.toContain('شاید گذاشته شده باشد')
    }
  })

  it('another card holds its order: that is said, in place of the presses (V7, string 13)', () => {
    const markup = answerOf(HELD)
    expect(textOf(markup)).toBe('سفارش 405771851 در متاتریدر هست ولی در کارت P-AAAAA ثبت شده — اول آن کارت را روشن کنید.')
    expect(markup).not.toContain('<button')
    expect(answerOf(READ)).toMatch(THERE)
    expect(answerOf(null)).toMatch(NOT_THERE)
  })
})

describe('the card’s line — settled', () => {
  it('not placed: by his word, or the journal’s — and when; the refusal’s words give way', () => {
    expect(textOf(line([NOT_PLACED]))).toBe('گذاشته نشد — به گفتهٔ شما 14:37')
    expect(textOf(line([{ ...NOT_PLACED, settled_by: 'JOURNAL' }]))).toBe('گذاشته نشد — ژورنال در متاتریدر نیافت 14:37')
    expect(textOf(line([NOT_PLACED], 'en'))).toBe('Not placed — by your word 14:37')
  })

  it('found: what it is, and who found it — after a cancel’s words too', () => {
    expect(textOf(line([FOUND]))).toContain('در انتظار پر شدن · تا 13:57 بروکر · ژورنال در متاتریدر پیدایش کرد 14:37')
    expect(textOf(line([{ ...FOUND, settled_by: 'OWNER' }]))).toContain('در انتظار پر شدن · تا 13:57 بروکر · به گفتهٔ شما 14:37')
    // H1: his two rows of 2026-11-24, as they read after the release.
    expect(textOf(line([{ ...FOUND, status: 'FILLED', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52' }]))).toBe('پر شد · 13:02 بروکر · ژورنال در متاتریدر دیدش 14:37')
    expect(textOf(line([{ ...FOUND, status: 'EXPIRED', ended_broker: '2026-11-24T13:57:00' }]))).toBe('منقضی شد · 13:57 بروکر · ژورنال در متاتریدر دیدش 14:37')
    const removed = { ...FOUND, status: 'REMOVED', cancel_id: 'c0ffee01', cancel_reason: 'OWNER', cancel_at: '2026-11-24T11:09:00.000Z', ended_broker: '2026-11-24T13:09:02' } as const
    expect(textOf(line([removed]))).toBe('لغو 14:39: به دستور شما · ژورنال در متاتریدر دیدش 14:37')
    // Named by him and ended by the EA's own answer: still his word; ended by the journal's reading: what it saw, never "found".
    expect(textOf(line([{ ...removed, settled_by: 'OWNER' }]))).toBe('لغو 14:39: به دستور شما · به گفتهٔ شما 14:37')
    expect(textOf(line([{ ...FOUND, status: 'FILLED', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52' }], 'en'))).toBe('Filled · 13:02 broker time · seen in MetaTrader by the journal 14:37')
  })

  it('every settled send in the list under it says the same', () => {
    expect(textOf(line([{ ...DOUBT, id: 'newer000', status: 'EXPIRED', refusal: null, retcode: null, order_ticket: 'ORDER:1' }, NOT_PLACED]))).toContain('ارسال 14:35 · گذاشته نشد — به گفتهٔ شما 14:37')
  })
})

describe('an adopted order — what the executor does not keep for it (string 9, with m4’s words)', () => {
  it('its price; and, where the broker does not keep its time, its time — and that a stopped day leaves it past it', () => {
    expect([unwatchedOf(FOUND), unwatchedOf({ ...FOUND, cancel_price: '3620.00', cancel_when: 'GE' })]).toEqual(['nothing', 'price'])
    for (const expiry_kind of ['DAY', 'GTC', null] as const) expect(unwatchedOf({ ...FOUND, expiry_kind })).toBe('time')
    expect(unwatchedOf({ ...FOUND, status: 'EXPIRED', expiry_kind: 'GTC' })).toBe('nothing')
    expect(unwatchedOf({ ...FOUND, doubt: null, settled_by: null, settled_at: null, cancel_price: '3620.00', cancel_when: 'GE', expiry_kind: 'GTC' })).toBe('nothing') // the EA's own: it watches it
  })

  it('a line under the order, in words', () => {
    const price = line([{ ...FOUND, cancel_price: '3620.00', cancel_when: 'GE' }])
    expect(price).toContain('data-executor-unwatched="price"')
    expect(textOf(price)).toContain('اجراکننده شرط‌های این سفارش را نمی‌پاید — «لغو و ارسال دوباره» آن را به دیدش برمی‌گرداند.')
    expect(textOf(price)).not.toContain('روزِ متوقف')
    const time = line([{ ...FOUND, expiry_kind: 'GTC' }])
    expect(textOf(time)).toContain('«لغو و ارسال دوباره» آن را به دیدش برمی‌گرداند. پس از ساعت لغوش، روزِ متوقف هم آن را برنمی‌دارد.')
    expect(line([FOUND])).not.toContain('data-executor-unwatched')
  })
})

describe('two orders of the plan live at once (string 8b, as a state)', () => {
  const second: ExecutorOrder = { ...FOUND, id: 'second00', order_ticket: 'ORDER:405771860', doubt: null, settled_by: null, settled_at: null }

  it('is a line of its own, whoever found the second — and no line for one live order beside an ended one', () => {
    const markup = line([second, FOUND])
    expect(markup).toMatch(/role="status" data-executor-two="true">اکنون دو سفارش این پلن در متاتریدر است — یکی را همان‌جا بردارید\.</)
    const half = { ...second, id: 'half0002', part: 2 as const, part_of: second.id }
    expect(twoLive([half, second]), 'the halves of one send are one (PLAN-PARTS-2)').toBe(false)
    expect(twoLive([half, second, FOUND])).toBe(true)
    expect([twoLive([second, FOUND]), twoLive([second]), twoLive([second, { ...FOUND, status: 'FILLED' }])]).toEqual([true, false, false])
    expect(line([second, NOT_PLACED])).not.toContain('data-executor-two')
  })
})

describe('what the line watches', () => {
  const at = Date.parse('2026-11-24T11:08:00.000Z')
  const END = Date.parse('2026-11-24T11:57:00.000Z') + 5 * 60_000

  it('a live order, a doubt at any age, a not-placed one until its order’s own end — in any of the plan’s sends', () => {
    expect([watchedAt([FOUND], at), watchedAt([DOUBT], at), watchedAt([DOUBT], END + 86_400_000)]).toEqual([true, true, true])
    expect([watchedAt([NOT_PLACED], END - 1), watchedAt([NOT_PLACED], END)]).toEqual([true, false])
    expect(watchedAt([{ ...NOT_PLACED, expires_at: null }], Date.parse(DOUBT.created_at) + LIVE_FOR_MS - 1)).toBe(true)
    expect([watchedAt([{ ...FOUND, status: 'EXPIRED' }], at), watchedAt([{ ...DOUBT, retcode: 10_027 }], at), watchedAt([], at)]).toEqual([false, false, false])
    expect(watchedAt([{ ...FOUND, status: 'EXPIRED' }, NOT_PLACED], at)).toBe(true)
  })

  it('a settlement moves the key; so does an earlier send’s', () => {
    expect(lineKeyOf([NOT_PLACED])).not.toBe(lineKeyOf([DOUBT]))
    expect(lineKeyOf([FOUND, { ...NOT_PLACED, id: 'earlier0' }])).not.toBe(lineKeyOf([FOUND, { ...FOUND, id: 'earlier0' }]))
    expect(lineKeyOf([DOUBT])).toBe(lineKeyOf([{ ...DOUBT }]))
  })

  it('an order that turned up is news once: from not placed to waiting or filled, never a mount’s own first look', () => {
    expect(turnedUpOf([NOT_PLACED], [FOUND])).toEqual([FOUND])
    expect(turnedUpOf([NOT_PLACED], [{ ...FOUND, status: 'FILLED' }])).toHaveLength(1)
    expect(turnedUpOf(undefined, [FOUND])).toEqual([])
    expect(turnedUpOf([FOUND], [FOUND])).toEqual([])
    expect(turnedUpOf([DOUBT], [FOUND])).toEqual([]) // a doubt found is what the journal was looking for
    expect(turnedUpOf([NOT_PLACED], [{ ...FOUND, status: 'EXPIRED' }])).toEqual([]) // gone already: its line says it
    expect(turnedUpOf([{ ...NOT_PLACED, id: 'earlier0' }], [FOUND])).toEqual([])
  })
})

describe('the order’s number', () => {
  it('digits only, as he types or pastes it — a Persian keyboard’s too; never a leading zero, never longer than MetaTrader’s', () => {
    expect([ticketDigits('405771851'), ticketDigits('#405 771 851'), ticketDigits('ORDER:405771851'), ticketDigits('')]).toEqual(['405771851', '405771851', '405771851', ''])
    const keyboard = (zero: number): string => [4, 0, 5].map((digit) => String.fromCharCode(zero + digit)).join('')
    expect([ticketDigits(keyboard(0x06f0)), ticketDigits(keyboard(0x0660))]).toEqual(['405', '405'])
    expect([ticketDigits('00405'), ticketDigits('0'), ticketDigits('1'.repeat(30))]).toEqual(['405', '', '1'.repeat(19)])
  })
})

describe('the send dialog’s rows', () => {
  const unknown: GateRow = { gate: 'S7', pass: false, reason: { key: 'plan-unknown', order: 'wrns80gb', refusal: 'SEND_FAILED', retcode: 10_031, look: READ } }
  const rows = (all: readonly GateRow[], language: Language = 'fa'): string => html(createElement(SendGateRows, { rows: all, currency: 'USD', onFix: () => undefined, onSaid: () => undefined }), [], language)

  it('S7, a doubt: what MetaTrader answered, which read the journal looked at — and the question with its two presses under it, in the same row', () => {
    const markup = rows([{ gate: 'S6', pass: true, reason: { key: 'day-ok' } }, unknown, { gate: 'S9', pass: true, reason: { key: 'switch-on' } }])
    expect(textOf(markup)).toBe('✓ قوانین روز اجازه می‌دهند✖ متاتریدر جواب روشنی نداد (متاتریدر به سرور بروکر وصل نبود (کد 10031)) — شاید سفارش گذاشته شده باشد. '
      + 'ژورنال دنبالش می‌گردد (آخرین خواندن معامله‌ها 14:36:40).اگر در متاتریدر هست یا نیست، بگویید:در متاتریدر هستدر متاتریدر نیست✓ اجرای پلن از ژورنال روشن است')
    expect(markup).toMatch(/data-send-gate="S7">[^<]*<\/p><div[^>]*data-doubt-answer="wrns80gb"/)
    expect(markup).toMatch(THERE)
    expect(markup).toMatch(NOT_THERE)
  })

  it('DUPLICATE_ID, no read yet, another card holding it: each said', () => {
    expect(textOf(rows([{ ...unknown, reason: { key: 'plan-unknown', order: 'wrns80gb', refusal: 'DUPLICATE_ID', retcode: null, look: null } }])))
      .toContain('✖ متاتریدر جواب روشنی نداد (شناسهٔ تکراری) — شاید سفارش گذاشته شده باشد. ژورنال دنبالش می‌گردد (معامله‌ها از آن پس خوانده نشده).')
    const held = rows([{ ...unknown, reason: { key: 'plan-unknown', order: 'wrns80gb', refusal: 'SEND_FAILED', retcode: 10_031, look: HELD } }])
    expect(textOf(held)).toContain('سفارش 405771851 در متاتریدر هست ولی در کارت P-AAAAA ثبت شده — اول آن کارت را روشن کنید.')
    expect(held).not.toContain('<button')
    expect(textOf(rows([unknown], 'en'))).toContain('✖ MetaTrader gave no clear answer (MetaTrader had no connection to the broker’s server (code 10031)) — the order may have been placed. The journal is looking for it (last deals read 14:36:40).If it is in MetaTrader, or is not, say so:')
  })

  it('no other row carries them: a SENT order waits for the executor, a «not placed» for one read', () => {
    const waiting = rows([{ gate: 'S7', pass: false, reason: { key: 'plan-waiting', since: '2026-11-24T11:05:14.000Z' } }])
    expect(textOf(waiting)).toBe('✖ اجراکننده از 14:35 جواب نداده — اگر متاتریدر بسته است بازش کنید؛ با روشن شدنش جواب می‌آید')
    for (const markup of [waiting, rows([{ gate: 'S7', pass: false, reason: { key: 'settle-read' } }]), rows([{ gate: 'S7', pass: false, reason: { key: 'plan-cancelling' } }])]) expect(markup).not.toContain('data-doubt')
  })

  it('«اصلاح» stays beside a ✖ a box of the plan can change', () => {
    expect(rows([{ gate: 'S1', pass: false, reason: { key: 'stop-side' } }])).toContain('data-executor-fix="S1"')
  })
})

/**
 * **The nine rows that write a figure, each figure isolated left to right** (GUARD-BOX-1's ask; D-155, D-163): bare, «✓ ریسک 25.00
 * USD در سقف …» is drawn with its code before its number. Red-proof: one row's `ltr` taken out.
 */
describe('the figures of the send dialog’s rows', () => {
  const rows = (reason: GateRow['reason'], language: Language): string => html(createElement(SendGateRows, { rows: [{ gate: 'S3', pass: true, reason }], currency: 'USD', onFix: () => undefined, onSaid: () => undefined }), [], language)
  const isolated = (markup: string): string[] => [...markup.matchAll(/<bdi dir="ltr">([^<]*)<\/bdi>/g)].map(([, figure]) => figure ?? '')

  it.each([
    ['rr-ok', { key: 'rr-ok', rr_hundredths: 200, min_hundredths: 150, source: 'setup' }, ['R:R 2.00', '1.50'], '✓ R:R 2.00 — حداقل پلی 1.50'],
    ['rr-below', { key: 'rr-below', rr_hundredths: 140, min_hundredths: 200, source: 'setup' }, ['R:R 1.40', '2.00'], '✖ R:R 1.40 کمتر از حداقل 2.00 (پلی)'],
    ['rr-unset', { key: 'rr-unset', rr_hundredths: 140 }, ['R:R 1.40'], '✓ R:R 1.40 — حداقل تنظیم نشده'],
    ['risk-ok', { key: 'risk-ok', risk_minor: 2_500, cap_minor: 10_000 }, ['25.00 USD', '100.00 USD'], '✓ ریسک 25.00 USD در سقف هر معامله 100.00 USD'],
    ['risk-above', { key: 'risk-above', risk_minor: 12_500, cap_minor: 10_000 }, ['125.00 USD', '100.00 USD'], '✖ ریسک پلن 125.00 USD بیشتر از سقف هر معامله 100.00 USD'],
    ['risk-unset', { key: 'risk-unset', risk_minor: 2_500 }, ['25.00 USD'], '✓ ریسک 25.00 USD — سقف هر معامله تنظیم نشده'],
    ['budget-ok', { key: 'budget-ok', room_minor: 5_000, risk_minor: 2_500 }, ['50.00 USD', '25.00 USD'], '✓ جای بودجهٔ روز 50.00 USD برای 25.00 USD'],
    ['budget-low', { key: 'budget-low', room_minor: 2_500, risk_minor: 5_000 }, ['25.00 USD', '50.00 USD'], '✖ جای بودجهٔ روز 25.00 USD کمتر از ریسک پلن 50.00 USD'],
    ['prop-low', { key: 'prop-low', which: 'daily', room_minor: 2_500, risk_minor: 5_000 }, ['25.00 USD', '50.00 USD'], '✖ افت روزانهٔ پراپ: جای 25.00 USD، کمتر از ریسک پلن 50.00 USD'],
  ] as const)('%s', (_key, reason, figures, said) => {
    const markup = rows(reason, 'fa')
    expect(isolated(markup)).toEqual(figures)
    expect(textOf(markup)).toBe(said)
    expect(isolated(rows(reason, 'en'))).toEqual(figures)
  })

  it('no R:R and no minimum: no figure, none isolated', () => {
    expect(isolated(rows({ key: 'rr-unset', rr_hundredths: null }, 'fa'))).toEqual([])
  })
})
