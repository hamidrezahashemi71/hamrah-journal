import { describe, expect, it } from 'vitest'

import { boxColumns, boxDraft, boxFromDraft, boxOf, boxProblems, boxSummary, invalidationOf, levelText, NO_OPENING, openedFrom, openingNow, openingOf, type BoxTexts } from './box.ts'

/**
 * **The «لغو ساختاری» box as data** (PLAN-CANCEL-1A, D-1043; no DOM layer, D-034) — the columns a save sends, what refuses
 * it and under which box, the closed line, and the draft. #P-M0ESF's figures: a Sell Limit at 3582.50, its structural cancel
 * at 3560.00, until 13:00 broker, invalidated by an M5 close above 3591.50.
 *
 * Red-proofs, each against this file alone: the passed check reading any Bid, however old — "a Bid older than ten seconds"
 * red; an untouched level parsed from its text — "an edit opened before the scale" red (data-integrity-reviewer's M-1);
 * the reason kept with no level — "a reason with no level" red.
 */
const SCALE = 100
const EMPTY: BoxTexts = { level: null, reason: '', expiry: '', invLevel: null }
const FULL: BoxTexts = { level: '3560.00', reason: '\tاگر قیمت بدون برگشت بریزد ', expiry: '13:00', invKind: 'M5_CLOSE_BEYOND', invLevel: '3591.50' }
const facts = (over: Partial<Parameters<typeof boxProblems>[2]> = {}) => ({ scale: SCALE, entryScaled: 358_250, direction: 'SHORT' as const, bid: null, nowMs: 1_000_000, ...over })
const CARD = { structural_cancel_price_scaled: 356_000, structural_cancel_reason: 'why', plan_expiry_broker_minute: 780, invalidation_kind: 'M5_CLOSE_BEYOND' as const, invalidation_level_scaled: 359_150 }

describe('the columns a save sends', () => {
  it('his three parts, «چرا» one trimmed line, the minute of the broker’s day', () => {
    expect(boxColumns(FULL, NO_OPENING, SCALE)).toEqual({
      structural_cancel_price_scaled: 356_000, structural_cancel_reason: 'اگر قیمت بدون برگشت بریزد', plan_expiry_broker_minute: 780,
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 359_150,
    })
    expect(boxColumns(EMPTY, NO_OPENING, SCALE)).toEqual({ structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: null, invalidation_kind: null, invalidation_level_scaled: null })
  })

  it('an edit opened before the scale is known saves the card’s own figures — never its integers read as text (M-1)', () => {
    const texts = boxOf(CARD)
    expect(levelText(texts, openingOf(CARD), null)).toBe('')
    expect(boxColumns(texts, openingOf(CARD), null)).toEqual(CARD)
    expect(boxColumns(texts, openingOf(CARD), SCALE)).toEqual(CARD)
    expect(levelText(texts, openingOf(CARD), SCALE)).toBe('3560.00')
  })

  it('a new built plan’s invalidation is the derivation’s until he types his own', () => {
    const opening = { level_scaled: null, invalidation: { rule: 'TRADES_BEYOND' as const, level_scaled: 359_000 } }
    expect(boxColumns(EMPTY, opening, SCALE)).toMatchObject({ invalidation_kind: 'TRADES_BEYOND', invalidation_level_scaled: 359_000 })
    expect(invalidationOf({ ...EMPTY, invLevel: '3595.00' }, opening, SCALE)).toEqual({ rule: 'TRADES_BEYOND', level: '3595.00' })
    expect(boxColumns({ ...EMPTY, invLevel: '' }, opening, SCALE)).toMatchObject({ invalidation_kind: null, invalidation_level_scaled: null })
  })
})

describe('what a new plan’s box opens from (SCAN-2, D-1262)', () => {
  it('a block’s own figures — and empty when it names none', () => {
    const from = openedFrom(undefined, { ...CARD, outside: {} })
    expect(from).toStrictEqual(CARD)
    expect(boxColumns(boxOf(from), openingOf(CARD), SCALE)).toEqual(CARD)
    expect(boxOf(from)).toMatchObject({ level: null, reason: 'why', expiry: '13:00' })
    expect(boxOf(openedFrom(undefined, { outside: {} }))).toEqual(boxOf(undefined))
  })

  it('a block’s levels only while the form is on its symbol: on another, nothing is read at a scale it was not written in', () => {
    const derived = { rule: 'TRADES_BEYOND' as const, level_scaled: 1 }
    const on = (symbol: string | null) => openingNow({ card: undefined, from: CARD, symbol, seedSymbol: 'XAUUSD', derived: null })
    expect(on('XAUUSD')).toEqual(openingOf(CARD))
    expect(on('EURUSD')).toEqual(NO_OPENING)
    expect(on(null)).toEqual(NO_OPENING) // «—»: no position, so no price of it
    expect(boxColumns(boxOf(CARD), on('EURUSD'), 100_000)).toMatchObject({ structural_cancel_price_scaled: null, invalidation_kind: null, invalidation_level_scaled: null })
    // An edit keeps its card's figures whatever the symbol, and a plan with no block the derivation's — as before.
    expect(openingNow({ card: CARD, from: undefined, symbol: 'EURUSD', seedSymbol: 'XAUUSD', derived })).toEqual(openingOf(CARD))
    expect(openingNow({ card: undefined, from: undefined, symbol: 'XAUUSD', seedSymbol: 'XAUUSD', derived })).toEqual({ level_scaled: null, invalidation: derived })
  })

  it('nothing from any other seed, whatever it holds; the card itself on an edit', () => {
    expect(openedFrom(undefined, CARD)).toBeUndefined()
    expect(openedFrom(undefined, undefined)).toBeUndefined()
    expect(openedFrom(CARD, { structural_cancel_reason: 'a seed’s', outside: {} })).toBe(CARD)
  })
})

describe('what refuses the save, under its own box', () => {
  it('the entry itself, no entry, a reason with no level, a time not HH:MM, an unreadable price', () => {
    expect(boxProblems({ ...EMPTY, level: '3582.50' }, NO_OPENING, facts()).structural_cancel_price_scaled).toEqual({ key: 'equals-entry' })
    expect(boxProblems({ ...EMPTY, level: '3560.00' }, NO_OPENING, facts({ entryScaled: null })).structural_cancel_price_scaled).toEqual({ key: 'needs-entry' })
    expect(boxProblems({ ...EMPTY, reason: 'why' }, NO_OPENING, facts()).structural_cancel_reason).toEqual({ key: 'reason-alone' })
    expect(boxProblems({ ...EMPTY, expiry: '13' }, NO_OPENING, facts()).plan_expiry_broker_minute).toEqual({ key: 'expiry' })
    expect(boxProblems({ ...EMPTY, level: '3560.005' }, NO_OPENING, facts()).structural_cancel_price_scaled).toEqual({ key: 'unreadable', text: '3560.005' })
    expect(boxProblems(FULL, NO_OPENING, facts())).toEqual({})
    expect(boxProblems(boxOf(CARD), openingOf(CARD), facts())).toEqual({})
  })

  it('the price has already passed the level — on a Bid read within ten seconds, never an older one', () => {
    expect(boxProblems(FULL, NO_OPENING, facts({ bid: { bidScaled: 355_900, atMs: 995_000 } })).structural_cancel_price_scaled).toEqual({ key: 'passed', bid: '3559.00' })
    expect(boxProblems(FULL, NO_OPENING, facts({ bid: { bidScaled: 355_900, atMs: 989_000 } })).structural_cancel_price_scaled).toBeUndefined()
    expect(boxProblems(FULL, NO_OPENING, facts({ bid: { bidScaled: 357_000, atMs: 995_000 } })).structural_cancel_price_scaled).toBeUndefined()
  })

  it('an invalidation on the winning side — at the entry is his structure; a level with no kind asks for one', () => {
    expect(boxProblems({ ...EMPTY, invKind: 'M5_CLOSE_BEYOND', invLevel: '3570.00' }, NO_OPENING, facts()).invalidation_level_scaled).toEqual({ key: 'inv-side', side: 'SHORT' })
    expect(boxProblems({ ...EMPTY, invKind: 'M5_CLOSE_BEYOND', invLevel: '3582.50' }, NO_OPENING, facts())).toEqual({})
    expect(boxProblems({ ...EMPTY, invLevel: '3591.50' }, NO_OPENING, facts()).invalidation_kind).toEqual({ key: 'inv-kind' })
  })
})

describe('the closed box and the draft', () => {
  it('names what it holds, and only that — nothing priced while the scale is unknown', () => {
    expect(boxSummary(FULL, NO_OPENING, SCALE)).toEqual({ level: '3560.00', expiry: '13:00', invalidation: { rule: 'M5_CLOSE_BEYOND', level: '3591.50' } })
    expect(boxSummary({ ...EMPTY, expiry: '13:00' }, NO_OPENING, SCALE)).toEqual({ level: null, expiry: '13:00', invalidation: null })
    expect(boxSummary(boxOf(CARD), openingOf(CARD), null)).toEqual({ level: null, expiry: '13:00', invalidation: null })
  })

  it('survives a reload as he left it — an untouched part stays untouched, its figure the opening’s', () => {
    expect(boxFromDraft(boxDraft(FULL), EMPTY)).toEqual(FULL)
    expect(boxFromDraft(boxDraft(boxOf(CARD)), boxOf(CARD))).toEqual(boxOf(CARD))
    expect(boxDraft(boxOf(CARD))).not.toHaveProperty('cancelLevel')
  })
})
