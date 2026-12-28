import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { formatMinor } from '../../../shared/money.ts'
import type { GateReason } from '../../../shared/executor/send-gates.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { gateText as gateNode, readText, sendLine, statusText } from './gateText.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **The words of a gate row and of a sent order's line** (EXEC-1, §82). The server judged every gate; these only word
 * them — every figure in Latin digits, the broker's clock named as such.
 */
const money = (minor: number): string => `${formatMinor(minor)} USD`
const mood = (name: string): string => name
/** A row's words as they are read — the figures' own isolation is `settle-page.test.ts`'s. */
const textOf = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<[^>]+>/g, '')
const gateText = (...args: Parameters<typeof gateNode>): string => textOf(gateNode(...args))

const ORDER: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: 'p', login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-22T12:52:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null,
  cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 1, created_at: '2026-10-22T08:52:00.000Z', updated_at: '2026-10-22T08:52:01.000Z',
}

describe('a gate row', () => {
  it('words a two-target plan’s halves (D-1237), the average said beside them and never as what was judged', () => {
    const rr = { first_hundredths: 100, second_hundredths: 200, average_hundredths: 150 }
    expect(gateText({ key: 'rr-parts-below', ...rr, min_hundredths: 150, source: 'account' }, fa, money, mood)).toBe('✖ R:R نیمهٔ اول 1.00، دوم 2.00 (میانگین 1.50) — هر نیمه باید به حداقل 1.50 برسد (حساب)')
    expect(gateText({ key: 'rr-parts-ok', ...rr, min_hundredths: 100, source: 'setup' }, en, money, mood)).toBe('✓ R:R of the first half 1.00, the second 2.00 (average 1.50) — the play’s minimum is 1.00')
    expect(gateText({ key: 'rr-parts-unset', ...rr, average_hundredths: null }, en, money, mood)).toBe('✓ R:R of the first half 1.00, the second 2.00 — no minimum is set')
    expect(gateText({ key: 'half-below-min', half: 2, lots_hundredths: 1, min_lot: 2 }, fa, money, mood)).toBe('✖ حجم نیمهٔ دوم 0.01 کمتر از حداقل لات 0.02')
    expect(gateText({ key: 'half-off-step', half: 1, lots_hundredths: 5, lot_step: 2 }, en, money, mood)).toBe('✖ The first half, 0.05 lots, is not on the lot step 0.02')
    expect(gateText({ key: 'half-empty', half: 1 }, en, money, mood)).toBe('✖ The first half has no volume')
    expect(gateText({ key: 'target2-side' }, fa, money, mood)).toBe('✖ هدف دوم دورتر از حد سود نیست')
  })

  it('words each reason with its numbers', () => {
    expect(gateText({ key: 'budget-low', room_minor: 5_000, risk_minor: 5_200 }, fa, money, mood)).toBe('✖ جای بودجهٔ روز 50.00 USD کمتر از ریسک پلن 52.00 USD')
    expect(gateText({ key: 'rr-below', rr_hundredths: 140, min_hundredths: 200, source: 'setup' }, fa, money, mood)).toBe('✖ R:R 1.40 کمتر از حداقل 2.00 (پلی)')
    expect(gateText({ key: 'incomplete', missing: ['target', 'lots'] }, fa, money, mood)).toBe('✖ پلن کامل نیست: حد سود، حجم')
    expect(gateText({ key: 'revenge', until_broker_unix: Date.parse('2026-10-22T12:15:00Z') / 1000 }, en, money, mood)).toBe('✖ The window after a loss runs until 12:15 broker time')
    expect(gateText({ key: 'heartbeat-stale' }, fa, money, mood)).toBe('✖ اجراکننده در متاتریدر روشن نیست')
    // PAUSE-1 (D-1121): S6 while «مکث» is in force — its broker end, or "until you resume".
    const halfPast = Date.parse('2026-10-22T14:30:00Z') / 1000
    expect(gateText({ key: 'paused', until_broker_unix: halfPast }, fa, money, mood)).toBe('✖ روز در مکث است — تا 14:30 بروکر')
    expect(gateText({ key: 'paused', until_broker_unix: halfPast }, en, money, mood)).toBe('✖ The day is paused — until 14:30 broker')
    expect(gateText({ key: 'paused', until_broker_unix: null }, fa, money, mood)).toBe('✖ روز در مکث است — تا ادامهٔ شما')
    expect(gateText({ key: 'paused', until_broker_unix: null }, en, money, mood)).toBe('✖ The day is paused — until you resume')
    expect(gateText({ key: 'algo-off' }, fa, money, mood)).toBe('✖ الگو تریدینگ در متاتریدر خاموش است (Ctrl+E)')
  })

  it('words what stands in the plan’s place (D-1273, FARSI §191)', () => {
    expect(gateText({ key: 'sibling-filled' }, fa, money, mood)).toBe('✖ گزینهٔ دیگر این سناریو پر شده است')
    expect(gateText({ key: 'sibling-unread' }, fa, money, mood)).toBe('✖ سفارش گزینهٔ دیگر این سناریو تمام شده و معامله‌های متاتریدر هنوز پس از آن خوانده نشده — چند ثانیه صبر کنید')
    expect(gateText({ key: 'by-hand' }, fa, money, mood)).toBe('✖ این پلن «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد')
    expect(gateText({ key: 'sibling-filled' }, en, money, mood)).toBe('✖ The other alternative of this scenario has filled')
    expect(gateText({ key: 'sibling-unread' }, en, money, mood)).toContain('have not been read since — wait a few seconds')
    expect(gateText({ key: 'by-hand' }, en, money, mood)).toContain('an order of your own may be in MetaTrader')
    // D-1274, A4 and A5.
    expect(gateText({ key: 'ticketed' }, fa, money, mood)).toBe('✖ این پلن تیکت متاتریدر دارد — سفارش یا پوزیشن خودش آنجا هست یا بوده است')
    expect(gateText({ key: 'sibling-by-hand' }, fa, money, mood)).toBe('✖ گزینهٔ دیگر این سناریو «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد')
    expect(gateText({ key: 'ticketed' }, en, money, mood)).toBe('✖ This plan holds a MetaTrader ticket — an order or a position of its own is there, or was')
    expect(gateText({ key: 'sibling-by-hand' }, en, money, mood)).toBe('✖ The other alternative is marked «Placed by hand» — an order of your own may be in MetaTrader')
  })

  // RISK-FRAME-1 (D-1207), FARSI §177 rows 8–9: a framed symbol's S3 names its two figures — to the stop, and with commissions.
  it('words a framed symbol’s S3 with both of its figures, and the first clause alone where the account has no limit', () => {
    const above: GateReason = { key: 'risk-above-symbol', symbol: 'US500', distance_minor: 6_000, cap_minor: 5_000 }
    expect(gateText(above, en, money, mood)).toBe('✖ To the stop 60.00 USD, above US500’s cap per trade 50.00 USD')
    expect(gateText(above, fa, money, mood)).toBe('✖ تا حد ضرر 60.00 USD، بیشتر از سقف هر معاملهٔ US500 50.00 USD')
    const ok: GateReason = { key: 'risk-ok-symbol', symbol: 'US500', distance_minor: 4_000, symbol_cap_minor: 5_000, risk_minor: 4_300, cap_minor: 20_000 }
    expect(gateText(ok, en, money, mood)).toBe('✓ To the stop 40.00 USD within US500’s 50.00 USD; with commissions 43.00 USD within the account’s 200.00 USD')
    expect(gateText(ok, fa, money, mood)).toBe('✓ تا حد ضرر 40.00 USD در سقف US500 50.00 USD؛ با کمیسیون 43.00 USD در سقف حساب 200.00 USD')
    expect(gateText({ ...ok, cap_minor: null }, en, money, mood)).toBe('✓ To the stop 40.00 USD within US500’s 50.00 USD')
    expect(gateText({ ...ok, cap_minor: null }, fa, money, mood)).toBe('✓ تا حد ضرر 40.00 USD در سقف US500 50.00 USD')
  })
})

describe('a sent order’s line', () => {
  it('says the spec’s own words for each status', () => {
    expect(statusText(ORDER, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر')
    expect(statusText({ ...ORDER, status: 'REFUSED', refusal: 'TOO_CLOSE' }, fa)).toBe('رد شد: نزدیک‌تر از حد مجاز به قیمت')
    expect(statusText({ ...ORDER, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_016 }, fa)).toBe('رد شد: بروکر نپذیرفت (کد 10016)')
    expect(statusText({ ...ORDER, status: 'FILLED' }, fa)).toBe('پر شد')
  })

  it('names the terminal’s own switch for a terminal-side retcode, never «بروکر نپذیرفت» (WRAP-3-LIVE item 1)', () => {
    // The first live send, 2026-10-27 15:50: 10027 is the terminal's «Algo Trading» button, not the broker.
    const refused = (retcode: number) => ({ ...ORDER, status: 'REFUSED' as const, refusal: 'SEND_FAILED' as const, retcode })
    expect(statusText(refused(10_027), fa)).toBe('رد شد: الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027)')
    expect(statusText(refused(10_027), en)).toBe('Refused: Algo Trading is off in MetaTrader (Ctrl+E) (code 10027)')
    expect(statusText(refused(10_018), fa)).toBe('رد شد: بازار بسته است (کد 10018)')
    expect(statusText(refused(10_016), fa)).toBe('رد شد: بروکر نپذیرفت (کد 10016)')
    expect(statusText({ ...ORDER, status: 'EXPIRED' }, fa)).toBe('منقضی شد')
  })

  it('names which rule removed it — «لغو شد: قانون Q1» — and a refused cancel', () => {
    expect(statusText({ ...ORDER, status: 'REMOVED', cancel_id: 'c0ffee00', cancel_reason: 'GATE_R29' }, fa)).toBe('لغو شد: قانون Q1')
    expect(statusText({ ...ORDER, cancel_id: 'c0ffee00', cancel_reason: 'OWNER' }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو شد: به دستور شما')
    expect(statusText({ ...ORDER, cancel_id: 'c0ffee00', cancel_reason: 'OWNER', cancel_refusal: 'BAD_TOKEN' }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: توکن نادرست')
  })

  it('a cancel refused with 10031 says MetaTrader had no connection — never «بروکر نپذیرفت» (EXEC-CANCEL-1, his 2026-11-23 12:26)', () => {
    const refused = { ...ORDER, cancel_id: 'dis3h3h1', cancel_reason: 'OWNER' as const, cancel_refusal: 'SEND_FAILED' as const, cancel_retcode: 10_031 }
    expect(statusText(refused, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031)')
    expect(statusText(refused, en)).toBe('Waiting to fill · until 12:52 broker time · The cancel was refused: MetaTrader had no connection to the broker’s server (code 10031)')
    // Any other code is the broker's, with its number; a refusal read before 0083 kept none.
    expect(statusText({ ...refused, cancel_retcode: 10_016 }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: بروکر نپذیرفت (کد 10016)')
    expect(statusText({ ...refused, cancel_retcode: null }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: بروکر نپذیرفت')
    // A send refused with 10031, the same words — and that it may have been placed all the same (EXEC-SENT-1: no definite refusal).
    expect(statusText({ ...ORDER, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031 }, fa)).toBe('رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031) — شاید گذاشته شده باشد')
  })
})

/** His clock, as the browser's is: a ledger instant (UTC) is said on it — 08:52Z is 12:22 in Tehran. */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

describe('S7 — a plan sent again (UX-9 item 1, §128)', () => {
  it('words each state of its own orders: an end that frees it, a live one, a cancel pending, an unknown outcome, a fill', () => {
    expect(gateText({ key: 'no-live' }, fa, money, mood)).toBe('✓ این پلن سفارش زنده ندارد')
    expect(gateText({ key: 'resend', last: 'EXPIRED' }, fa, money, mood)).toBe('✓ سفارش قبلی این پلن منقضی شد — ارسال دوباره')
    expect(gateText({ key: 'resend', last: 'REMOVED' }, en, money, mood)).toBe('✓ This plan’s last order was removed — it can be sent again')
    expect(gateText({ key: 'plan-waiting', since: '2026-10-22T08:52:00.000Z' }, fa, money, mood)).toBe('✖ اجراکننده از 12:22 جواب نداده — اگر متاتریدر بسته است بازش کنید؛ با روشن شدنش جواب می‌آید')
    expect(gateText({ key: 'plan-waiting', since: '2026-10-22T08:52:00.000Z' }, en, money, mood)).toBe('✖ The executor has not answered since 12:22 — if MetaTrader is closed, open it: its answer comes when it starts')
    expect(gateText({ key: 'plan-live', expires_broker: '2026-10-22T12:52:00' }, fa, money, mood)).toBe('✖ سفارش این پلن در متاتریدر است (تا 12:52 بروکر) — اول «لغو سفارش»')
    expect(gateText({ key: 'plan-cancelling' }, fa, money, mood)).toBe('✖ لغو سفارش فرستاده شد — منتظر برداشته شدن')
    const unknown: GateReason = { key: 'plan-unknown', order: 'k3f9x2ab', refusal: 'SEND_FAILED', retcode: 10_031, look: { read_at: '2026-10-22T08:53:07.250Z', held: null } }
    expect(gateText(unknown, fa, money, mood)).toBe('✖ متاتریدر جواب روشنی نداد (متاتریدر به سرور بروکر وصل نبود (کد 10031)) — شاید سفارش گذاشته شده باشد. ژورنال دنبالش می‌گردد (آخرین خواندن معامله‌ها 12:23:07).')
    expect(gateText({ ...unknown, retcode: null }, fa, money, mood)).toContain('(بروکر نپذیرفت) — شاید')
    expect(readText(null, fa)).toBe('معامله‌ها از آن پس خوانده نشده') // never the account's own 5-second read: the deals'
    expect(gateText({ key: 'plan-filled' }, fa, money, mood)).toBe('✖ سفارش این پلن پر شد — پلن پرشده دوباره فرستاده نمی‌شود')
  })

  it('a cancel says its own time when the ledger kept it (0073), and an earlier send is listed with its time and how it ended', () => {
    const cancelled = { ...ORDER, status: 'REMOVED' as const, cancel_id: 'c0ffee00', cancel_reason: 'OWNER' as const, cancel_at: '2026-10-22T08:55:00.000Z' }
    expect(statusText(cancelled, fa)).toBe('لغو 12:25: به دستور شما')
    expect(sendLine(cancelled, fa)).toBe('ارسال 12:22 · لغو 12:25: به دستور شما')
    expect(sendLine({ ...ORDER, status: 'EXPIRED' }, fa)).toBe('ارسال 12:22 · منقضی شد')
    expect(sendLine({ ...ORDER, status: 'EXPIRED' }, en)).toBe('Sent 12:22 · Expired')
  })

  it('a cancel past CANCEL_ANSWER_MS with no answer says so, judged at the line’s last read — and only then (EXEC-CANCEL-1, §148)', () => {
    const waiting = { ...ORDER, cancel_id: 'dis3h3h1', cancel_reason: 'OWNER' as const, cancel_at: '2026-10-22T08:56:14.441Z' }
    const at = Date.parse('2026-10-22T08:56:14.441Z')
    expect(statusText(waiting, fa, false, at + 14_999)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو 12:26: به دستور شما')
    expect(statusText(waiting, fa, false, at + 15_000)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو 12:26 — پاسخی نیامد')
    expect(statusText(waiting, en, false, at + 15_000)).toBe('Waiting to fill · until 12:52 broker time · Cancel sent 12:26 — no answer')
    expect(statusText(waiting, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو 12:26: به دستور شما') // no moment given: never
    expect(statusText({ ...waiting, status: 'REMOVED' }, fa, false, at + 60_000)).toBe('لغو 12:26: به دستور شما') // ended: its end speaks
  })
})

// Red-proofed against this file alone: the line without its try; try 1 said without the last-refusal rule (a final code got
// a try); both of `trySaidOf`'s guards dropped (his refused cancel got one). Its OWNER guard alone is masked: his refusal is
// always a last one, so `isLastRefusal` keeps the try off his line by itself.
describe('which of the journal’s tries the row’s cancel is (EXEC-CANCEL-2, §151 string 1)', () => {
  const journal = { ...ORDER, cancel_id: 'pc000001', cancel_reason: 'PLAN_CLOSED' as const, cancel_at: '2026-10-22T08:58:00.000Z' }
  const refused = { ...journal, cancel_refusal: 'SEND_FAILED' as const, cancel_retcode: 10_031 }

  it('a journal cancel refused 10031 at its first try says try 1 of 4; at its fourth, 4 of 4', () => {
    expect(statusText(refused, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031) · تلاش 1 از 4')
    expect(statusText({ ...refused, cancel_try: 4 }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031) · تلاش 4 از 4')
    expect(statusText(refused, en)).toBe('Waiting to fill · until 12:52 broker time · The cancel was refused: MetaTrader had no connection to the broker’s server (code 10031) · try 1 of 4')
  })

  it('an open try 2, and a REMOVED after it, carry try 2 of 4', () => {
    expect(statusText({ ...journal, cancel_try: 2 }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو 12:28: پلن بسته شد · تلاش 2 از 4')
    expect(statusText({ ...journal, cancel_reason: 'GATE_R1', cancel_try: 2, status: 'REMOVED' }, fa)).toBe('لغو 12:28: حد ضرر روزانه · تلاش 2 از 4')
  })

  it('his refused cancel, a first journal cancel carried out, and one refused with a final code: no try — today’s words', () => {
    expect(statusText({ ...refused, cancel_reason: 'OWNER' }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031)')
    expect(statusText({ ...journal, status: 'REMOVED' }, fa)).toBe('لغو 12:28: پلن بسته شد')
    expect(statusText({ ...refused, cancel_retcode: 10_027 }, fa)).toBe('در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027)')
  })
})
