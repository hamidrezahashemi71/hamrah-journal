import { describe, expect, it } from 'vitest'

import { EVENING_MARK } from '../../../shared/ai/evening.ts'
import { MORNING_MARK } from '../../../shared/ai/morning.ts'
import type { AiToday } from '../../../shared/ai/wire.ts'
import { AI_PANEL_KEY, answerOf, boxView, eveningAnswerAt, eveningOpen, eveningRefusalText, isEveningMark, morningRefusalText, morningSymbolBefore, readAiPanelOpen, refusedLine, serverOlderThanPage, tokens, writeAiPanelOpen } from './box.ts'
import fa from './locale/fa.ts'
import { createSseReader } from './sse.ts'

/**
 * Red-proofs, each against this file alone: `AI_KEY_WARN_DAYS` read as `< 7`; the reader's buffer reset on every chunk —
 * each turned a case below red. «ساخت #plan» left this file with PLAN-3: the plan is the bar pack's (`plan-build/`).
 */
const KEY = { set: true as const, last4: 'abcd', expires_on: '2026-11-04', days_left: 7 }
const today = (changed: Partial<AiToday> = {}): AiToday => ({
  day: '2026-10-28',
  verdict: { open: true, gate: 'MORNING', planCardId: null },
  meter: { used: 0, budget: 50_000 },
  key: KEY,
  thread: [],
  morning: null,
  dayEnded: false,
  evening: null,
  ...changed,
})

describe('the box', () => {
  it('may send in an open gate, and says the key expires from 7 days out', () => {
    expect(boxView(today(), false)).toEqual({ reason: null, gate: 'MORNING', expiresIn: 7, canSend: true })
    expect(boxView(today({ key: { ...KEY, days_left: 8 } }), false).expiresIn).toBeNull()
    expect(boxView(today({ key: { ...KEY, days_left: 0 } }), false).expiresIn).toBe(0)
  })

  it('is read-only with the reason when the gate is closed, and busy while an answer streams', () => {
    expect(boxView(today({ verdict: { open: false, reason: 'POSITION' } }), false)).toMatchObject({ reason: 'POSITION', canSend: false })
    expect(boxView(today({ verdict: { open: false, reason: 'SIM' } }), false)).toMatchObject({ reason: 'SIM', canSend: false })
    expect(boxView(today(), true)).toMatchObject({ reason: 'BUSY', canSend: false })
    expect(boxView(today({ day: null }), false)).toMatchObject({ reason: 'NO_DAY', canSend: false })
  })

  it('writes tokens in Latin digits, grouped', () => {
    expect(tokens(12_400)).toBe('12,400')
  })
})

describe('the stream reader', () => {
  it('reads whole events across chunks that cut them anywhere', () => {
    const reader = createSseReader()
    const wire = 'data: {"type":"delta","text":"سل"}\n\ndata: {"type":"delta","text":"ام"}\n\ndata: {"type":"refused","reason":"BUDGET"}\n\n'
    const got = [wire.slice(0, 7), wire.slice(7, 40), wire.slice(40)].flatMap((chunk) => reader.push(chunk))
    expect(got).toEqual([{ type: 'delta', text: 'سل' }, { type: 'delta', text: 'ام' }, { type: 'refused', reason: 'BUDGET' }])
  })
})

describe('a server older than the page (AI-1B item 00)', () => {
  const A = 'a'.repeat(40)
  const B = 'b'.repeat(40)
  it('says restart only when both commits are known and differ', () => {
    expect(serverOlderThanPage(A, B)).toBe(true)
    expect(serverOlderThanPage(A, A)).toBe(false)
    expect(serverOlderThanPage(null, B)).toBe(false)
    expect(serverOlderThanPage(A, null)).toBe(false)
  })
})

describe('an answer as the box draws it', () => {
  it('takes the machine block out and reads the scenario «ساخت #plan» is offered for', () => {
    const body = 'سناریو.\n\n```scenario\n{"symbol":"XAUUSD","direction":"SHORT","entry":"2345.10","stop":"2350.00","target":"2330.55","trigger":"رد از سطح","invalidation":"بسته شدن بالای 2350.00"}\n```'
    const { text, scenario } = answerOf({ body })
    expect(text).toBe('سناریو.')
    expect(scenario).toMatchObject({ symbol: 'XAUUSD', direction: 'SHORT', entry: '2345.10' })
  })
})

describe('the morning card in the box (AI-1B)', () => {
  it('knows a morning answer by the question row before it, and only that one', () => {
    const thread = [
      { role: 'USER' as const, body: `${MORNING_MARK} XAUUSD` }, { role: 'AI' as const, body: '…' },
      { role: 'USER' as const, body: 'کارت صبح؟' }, { role: 'AI' as const, body: '…' },
    ]
    expect(thread.map((_, index) => morningSymbolBefore(thread, index))).toEqual([null, 'XAUUSD', null, null])
  })

  it('says why a card was not made: the gate’s words for the gate, its own for the rest', () => {
    const words = { reasons: fa.reasons, morning: fa.morning }
    expect(morningRefusalText({ reason: 'POSITION', figure: null }, words)).toBe(fa.reasons.POSITION)
    expect(morningRefusalText({ reason: 'BUDGET_SHORT', figure: null }, words)).toBe('بودجهٔ امروز برای کارت صبح کافی نیست')
    expect(morningRefusalText({ reason: 'INVENTED', figure: '4061.00' }, words)).toBe('کارت صبح رد شد: 4061.00 در داده‌ها نیست')
  })
})

describe('the evening draft in the box (AI-1C)', () => {
  it('knows the draft’s answer by the mark before it — and only that answer', () => {
    const thread = [
      { role: 'USER' as const, body: EVENING_MARK }, { role: 'AI' as const, body: '…' },
      { role: 'USER' as const, body: 'پیش‌نویس مرور؟' }, { role: 'AI' as const, body: '…' },
    ]
    expect(thread.map((_, index) => eveningAnswerAt(thread, index))).toEqual([false, true, false, false])
    expect(thread.map(isEveningMark)).toEqual([true, false, false, false])
  })

  it('offers «پیش‌نویس مرور» only once the day is ended, and only under EVENING or with the gates off', () => {
    const ended = today({ dayEnded: true, verdict: { open: true, gate: 'EVENING', planCardId: null } })
    expect(eveningOpen(boxView(ended, false), ended)).toBe(true)
    const off = today({ dayEnded: true, verdict: { open: true, gate: 'ANY', planCardId: null } })
    expect(eveningOpen(boxView(off, false), off)).toBe(true)
    const notEnded = today({ dayEnded: false, verdict: { open: true, gate: 'ANY', planCardId: null } })
    expect(eveningOpen(boxView(notEnded, false), notEnded)).toBe(false)
    const alert = today({ dayEnded: true, verdict: { open: true, gate: 'ALERT', planCardId: 'p' } })
    expect(eveningOpen(boxView(alert, false), alert)).toBe(false)
    const shut = today({ dayEnded: true, verdict: { open: false, reason: 'POSITION' } })
    expect(eveningOpen(boxView(shut, false), shut)).toBe(false)
    expect(eveningOpen(boxView(ended, true), ended)).toBe(false)
  })

  it('says why a draft was not made: the gate’s words for the gate, its own for the rest', () => {
    const words = { reasons: fa.reasons, evening: fa.evening }
    expect(eveningRefusalText({ reason: 'POSITION', figure: null }, words)).toBe(fa.reasons.POSITION)
    expect(eveningRefusalText({ reason: 'NOT_ENDED', figure: null }, words)).toBe('پیش‌نویس مرور فقط پس از «پایان روز» نوشته می‌شود')
    expect(eveningRefusalText({ reason: 'INVENTED', figure: '47' }, words)).toBe('پیش‌نویس رد شد: 47 در خروجی روز نیست')
  })
})

/** UX-7 item 5 (D-850): the panel is something he opens — closed on a first load, then as he left it, per browser. */
describe('the chat panel, open or closed', () => {
  const memory = (): { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void } => {
    const kept = new Map<string, string>()
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value) } }
  }

  it('is closed on a first load, and as he left it after', () => {
    const storage = memory()
    expect(readAiPanelOpen(() => storage)).toBe(false)
    writeAiPanelOpen(() => storage, true)
    expect(storage.getItem(AI_PANEL_KEY)).toBe('open')
    expect(readAiPanelOpen(() => storage)).toBe(true)
    writeAiPanelOpen(() => storage, false)
    expect(readAiPanelOpen(() => storage)).toBe(false)
  })

  it('is closed, and says nothing, when the browser refuses its storage', () => {
    const refusing = (): never => { throw new Error('storage is off') }
    expect(readAiPanelOpen(refusing)).toBe(false)
    expect(() => { writeAiPanelOpen(refusing, true) }).not.toThrow()
  })
})

/** NOTE-1B (D-975): a held send says which ids named no card — the owner's ruling, never the nearest match. */
describe('the line a refused question leaves', () => {
  it('names the ids that matched no card, each with its #, in the copy’s own sentence', () => {
    expect(refusedLine({ reason: 'UNKNOWN_REF', refs: ['N-ZZZZZ', 'P-7K3QM'] }, fa)).toBe(fa.unknownRefs('#N-ZZZZZ, #P-7K3QM'))
    expect(refusedLine({ reason: 'UNKNOWN_REF', refs: ['N-ZZZZZ'] }, fa)).toContain('#N-ZZZZZ')
  })

  it('is the reason’s own line for every other refusal', () => {
    expect(refusedLine({ reason: 'BUDGET' }, fa)).toBe(fa.reasons.BUDGET)
    expect(refusedLine({ reason: 'UNKNOWN_REF' }, fa)).toBe(fa.reasons.UNKNOWN_REF)
  })
})
