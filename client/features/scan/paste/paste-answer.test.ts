import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../../../shared/broker-day.ts'
import type { BlockFacts } from '../../../../shared/scan/plan-block-seed.ts'
import { isPagePaste, pasteAnswer, type PastePage } from './pasteAnswer.ts'

/**
 * One Ctrl+V on a day page (SCAN-2, D-1267): whose it is, and what it comes to, in its order. Red-proofs, this file alone: a
 * paste into a text field taken; a paused day opening a form; another day's page opening one.
 */
const FACTS: BlockFacts = {
  instruments: [{ symbol: 'XAUUSD', price_scale: 100, lot_step: 1 }], setups: [{ id: 'NONE', name: null, version: null, retired_at: null }],
  brokerNow: brokerMidnight('2026-12-23') + 36_000, login: '12345678', seenAt: '2026-12-23T08:00:00.000Z',
}
const BLOCK = ['HAMRAH-PLAN 2', 'symbol: XAUUSD', 'side: LONG', 'entry: 3611.00', 'stop: 3606.60', 'lots: 0.10', 'END'].join('\n')
const answer = (text: string, over: Partial<Parameters<typeof pasteAnswer>[1]> = {}) => pasteAnswer(text, { isToday: true, paused: null, ready: true, facts: FACTS, ...over })

describe('what a paste comes to', () => {
  it('opens the plan form from a block, with its marker, its lots kept apart, and nothing that names a size', () => {
    const opened = answer(BLOCK)
    expect(opened).toMatchObject({ say: 'OPEN', seed: { symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 361_100, outside: { source: 'PLAN_BLOCK' }, outsideTerms: { lots: { total: 10, first: null }, expiryDay: null, brokerOffsetSeconds: 7_200 } } })
    expect(opened.say === 'OPEN' && Object.keys(opened.seed)).not.toEqual(expect.arrayContaining(['volume_lots_hundredths']))
  })

  it('answers in its order: no block, another day, a paused day, a refusal, a page not read yet', () => {
    const broken = BLOCK.replace('LONG', 'BUY')
    const all = { isToday: false, paused: 'paused', ready: false }
    expect(answer('some words', all)).toEqual({ say: 'NONE' })
    expect(answer(broken, all)).toEqual({ say: 'NOT_TODAY' })
    expect(answer(broken, { ...all, isToday: true })).toEqual({ say: 'PAUSED', line: 'paused' })
    expect(answer(broken, { ready: false })).toMatchObject({ say: 'REFUSED', refusal: { line: 3 } })
    expect(answer(BLOCK, { ready: false })).toEqual({ say: 'NOT_READY' })
    expect(answer(BLOCK.replace('XAUUSD', 'US500'))).toMatchObject({ say: 'REFUSED', refusal: { line: 2, why: { why: 'NO_SYMBOL', symbol: 'US500' } } })
  })
})

describe('whose a paste is', () => {
  const page = (over: Partial<PastePage> = {}): PastePage => ({ hasOpen: () => false, typing: false, ownKeys: false, ...over })
  const text = { text: BLOCK, files: 0 }

  it('is the page’s with nothing open and no field in hand', () => {
    expect(isPagePaste(page(), text)).toBe(true)
  })

  it('is not, in a field, a part with its own keys, or under an open dialog, list or menu — nor a picture’s', () => {
    expect(isPagePaste(page({ typing: true }), text)).toBe(false)
    expect(isPagePaste(page({ ownKeys: true }), text)).toBe(false)
    expect(isPagePaste(page({ hasOpen: (selector) => selector === 'dialog[open]' }), text)).toBe(false)
    expect(isPagePaste(page({ hasOpen: (selector) => selector.includes('menu') }), text)).toBe(false)
    expect(isPagePaste(page(), { ...text, files: 1 })).toBe(false)
    expect(isPagePaste(page(), { text: '', files: 0 })).toBe(false)
  })
})
