import { describe, expect, it } from 'vitest'

import { formatMinor } from '../../../shared/money.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { gateText, statusText } from './gateText.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **The words of a gate row and of a sent order's line** (EXEC-1, §82). The server judged every gate; these only word
 * them — every figure in Latin digits, the broker's clock named as such.
 */
const money = (minor: number): string => `${formatMinor(minor)} USD`
const mood = (name: string): string => name

const ORDER: ExecutorOrder = {
  id: 'k3f9x2ab', account_id: 'a', plan_card_id: 'p', login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-22T12:52:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null,
  cancel_refusal: null, last_ack_n: 1, created_at: '2026-10-22T08:52:00.000Z', updated_at: '2026-10-22T08:52:01.000Z',
}

describe('a gate row', () => {
  it('words each reason with its numbers', () => {
    expect(gateText({ key: 'budget-low', room_minor: 5_000, risk_minor: 5_200 }, fa, money, mood)).toBe('✖ جای بودجهٔ روز 50.00 USD کمتر از ریسک پلن 52.00 USD')
    expect(gateText({ key: 'rr-below', rr_hundredths: 140, min_hundredths: 200, source: 'setup' }, fa, money, mood)).toBe('✖ R:R 1.40 کمتر از حداقل 2.00 (ستاپ)')
    expect(gateText({ key: 'incomplete', missing: ['target', 'lots'] }, fa, money, mood)).toBe('✖ پلن کامل نیست: حد سود، حجم')
    expect(gateText({ key: 'revenge', until_broker_unix: Date.parse('2026-10-22T12:15:00Z') / 1000 }, en, money, mood)).toBe('✖ The window after a loss runs until 12:15 broker time')
    expect(gateText({ key: 'heartbeat-stale' }, fa, money, mood)).toBe('✖ اجراکننده در متاتریدر روشن نیست')
    expect(gateText({ key: 'algo-off' }, fa, money, mood)).toBe('✖ الگو تریدینگ در متاتریدر خاموش است (Ctrl+E)')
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
})
