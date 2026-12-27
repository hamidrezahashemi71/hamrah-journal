import { brokerClockOf, brokerMinuteOf, passedAlready, QUOTE_FRESH_MS } from '../../../shared/plan-cancel.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { invalidationOffSide, reasonOf, REASON_MAX_LENGTH } from '../../../shared/schemas/plan-cancel.ts'
import type { InvalidationKind } from '../../../shared/schemas/plan-rules.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import { parsePositiveScaled } from '../cards/risk/format.ts'

/**
 * **The plan form's «لغو ساختاری (اختیاری)» box, as data** (PLAN-CANCEL-1A, his rulings of 2026-11-20; D-1043) — pure: what
 * he typed in its three parts, the columns a save sends, what refuses the save, and the closed box's one line.
 *
 * 1. the structural cancel — a price and «چرا»;
 * 2. «ساعت انقضا» — HH:MM on the broker's clock, the send dialog's own field and pattern;
 * 3. «ابطال بعد از پر شدن» — the plan's own invalidation (0051), its kind and its level: the box is its one editor.
 *
 * **A price part he has not touched is its opening's scaled figure, never text** (data-integrity-reviewer's M-1, the
 * lesson of `useRiskDraft`'s `pendingPrices`): an edit opened before the instruments arrive has no scale to write its
 * text with, and a raw integer in a price box would be read back ×100 at the next save. Untouched, the box shows the
 * figure at the scale in force when it is drawn and the save sends the figure itself; touched, his text is parsed.
 * The opening is the card's own levels on an edit, the derivation «ساخت #plan» made on a new plan (the 1R target's way,
 * UX-8 A3).
 */
export interface BoxTexts {
  /** His level as typed; null while untouched — then the opening's. */
  readonly level: string | null
  readonly reason: string
  readonly expiry: string
  /** His chip; undefined while untouched — then the opening's kind. Null is a chip pressed off. */
  readonly invKind?: InvalidationKind | null
  /** His invalidation level as typed; null while untouched — then the opening's. */
  readonly invLevel: string | null
}

export interface Derived {
  readonly rule: InvalidationKind
  readonly level_scaled: number
}

/** What the untouched parts hold: the card's own figures on an edit, the derivation's invalidation on a new plan. */
export interface Opening {
  readonly level_scaled: number | null
  readonly invalidation: Derived | null
}

export const NO_OPENING: Opening = { level_scaled: null, invalidation: null }

type Saved = Pick<Card, 'structural_cancel_price_scaled' | 'structural_cancel_reason' | 'plan_expiry_broker_minute' | 'invalidation_kind' | 'invalidation_level_scaled'>

/** A figure as a box shows it — nothing while the scale is unknown (never the raw integer). */
const shown = (scaled: number | null, scale: number | null): string => (scaled === null || scale === null ? '' : formatScaled(scaled, scale))

/** The card's own figures, as the untouched parts hold them. */
export function openingOf(card: Saved): Opening {
  const { invalidation_kind: rule, invalidation_level_scaled: level } = card
  return { level_scaled: card.structural_cancel_price_scaled, invalidation: rule === null || level === null ? null : { rule, level_scaled: level } }
}

/**
 * **What the box opens from**: the card on an edit; on a new plan made from outside text, the text's own cancel level, expiry
 * and invalidation (SCAN-2, D-1262) — seeded, so he sees and may change each. **Any other new plan opens as it always did**: a
 * copy's or a calculator's seed has never filled this box, and does not begin to here.
 */
export function openedFrom(card: Saved | undefined, seed: (Partial<Saved> & { readonly symbol?: string | null; readonly outside?: unknown }) | undefined): Saved | undefined {
  if (card !== undefined || seed?.outside === undefined) return card
  return {
    structural_cancel_price_scaled: seed.structural_cancel_price_scaled ?? null, structural_cancel_reason: seed.structural_cancel_reason ?? null,
    plan_expiry_broker_minute: seed.plan_expiry_broker_minute ?? null, invalidation_kind: seed.invalidation_kind ?? null, invalidation_level_scaled: seed.invalidation_level_scaled ?? null,
  }
}

/**
 * What the untouched parts hold now: the card's figures on an edit, a block's on a new plan **while the form is still on the
 * block's symbol** — on another, whose prices have another scale, its integers would read as other prices, as the form empties
 * its own three for (data-integrity-reviewer, 2026-12-27) — and the derivation's on any other new plan.
 */
export function openingNow({ card, from, symbol, seedSymbol, derived }: {
  readonly card: Saved | undefined; readonly from: Saved | undefined
  /** The form's symbol now, and the one the seed's figures are written at — null for none. */
  readonly symbol: string | null; readonly seedSymbol: string | null
  readonly derived: Derived | null
}): Opening {
  const held = card ?? (symbol === seedSymbol ? from : undefined)
  return held === undefined ? { level_scaled: null, invalidation: derived } : openingOf(held)
}

/** What the box opens on: every price part untouched; «چرا» and «ساعت انقضا» as the card holds them (text, no scale). */
export function boxOf(card: Saved | undefined): BoxTexts {
  return {
    level: null,
    reason: card?.structural_cancel_reason ?? '',
    expiry: card?.plan_expiry_broker_minute == null ? '' : brokerClockOf(card.plan_expiry_broker_minute),
    invLevel: null,
  }
}

/** The level's box as drawn. */
export const levelText = (texts: BoxTexts, opening: Opening, scale: number | null): string => texts.level ?? shown(opening.level_scaled, scale)

/** The invalidation the box holds now — its kind and its level's text as drawn. */
export function invalidationOf(texts: BoxTexts, opening: Opening, scale: number | null): { rule: InvalidationKind | null; level: string } {
  return {
    rule: texts.invKind === undefined ? (opening.invalidation?.rule ?? null) : texts.invKind,
    level: texts.invLevel ?? shown(opening.invalidation?.level_scaled ?? null, scale),
  }
}

/** Its keys in the form's draft — prefixed so no other part's key collides (`planExtras.ts`'s rule); an untouched price part writes none. */
export const BOX_DRAFT_KEYS = { level: 'cancelLevel', reason: 'cancelWhy', expiry: 'cancelExpiry', invKind: 'invalidationKind', invLevel: 'invalidationLevel' } as const

export function boxDraft(texts: BoxTexts): Record<string, string> {
  return {
    ...(texts.level === null ? {} : { [BOX_DRAFT_KEYS.level]: texts.level }),
    [BOX_DRAFT_KEYS.reason]: texts.reason, [BOX_DRAFT_KEYS.expiry]: texts.expiry,
    ...(texts.invKind === undefined ? {} : { [BOX_DRAFT_KEYS.invKind]: texts.invKind ?? '' }),
    ...(texts.invLevel === null ? {} : { [BOX_DRAFT_KEYS.invLevel]: texts.invLevel }),
  }
}

const RULES: readonly InvalidationKind[] = ['M5_CLOSE_BEYOND', 'TRADES_BEYOND']

export function boxFromDraft(values: Readonly<Record<string, string>>, opening: BoxTexts): BoxTexts {
  const rule = values[BOX_DRAFT_KEYS.invKind]
  return {
    level: values[BOX_DRAFT_KEYS.level] ?? null,
    reason: values[BOX_DRAFT_KEYS.reason] ?? opening.reason,
    expiry: values[BOX_DRAFT_KEYS.expiry] ?? opening.expiry,
    ...(rule === undefined ? {} : { invKind: RULES.find((one) => one === rule) ?? null }),
    invLevel: values[BOX_DRAFT_KEYS.invLevel] ?? null,
  }
}

export type BoxColumns = Saved

/**
 * **The five columns a save sends** — an untouched price part its opening's figure as it is, a touched one his text
 * parsed (unreadable is null: `boxProblems` refuses the save before it is sent).
 */
export function boxColumns(texts: BoxTexts, opening: Opening, scale: number | null): BoxColumns {
  const parse = (text: string): number | null => (scale === null || text.trim() === '' ? null : parsePositiveScaled(text.trim(), scale, 'price'))
  const level = texts.level === null ? opening.level_scaled : parse(texts.level)
  const { rule } = invalidationOf(texts, opening, scale)
  const invLevel = texts.invLevel === null ? (opening.invalidation?.level_scaled ?? null) : parse(texts.invLevel)
  return {
    structural_cancel_price_scaled: level,
    structural_cancel_reason: level === null ? null : reasonOf(texts.reason),
    plan_expiry_broker_minute: brokerMinuteOf(texts.expiry),
    invalidation_kind: invLevel === null ? null : rule,
    invalidation_level_scaled: rule === null ? null : invLevel,
  }
}

/** A Bid MetaTrader gave the form, and when it was read (`readQuote`). */
export interface BidRead {
  readonly bidScaled: number
  readonly atMs: number
}

export type BoxProblem =
  | { readonly key: 'unreadable'; readonly text: string }
  | { readonly key: 'equals-entry' | 'needs-entry' | 'reason-alone' | 'reason-long' | 'expiry' | 'inv-kind' }
  | { readonly key: 'passed'; readonly bid: string }
  | { readonly key: 'inv-side'; readonly side: Direction }

/**
 * **What refuses the save, keyed by column** — the server's own rules said first under the box (0079's CHECKs; the
 * invalidation's side, `invalidationOffSide`), and the one the server cannot judge: **the price has already passed the
 * level** (his ruling of 13:32), against a Bid read within ten seconds of the save. With no fresh Bid it is not judged
 * (scope-warden's cut): the save goes on, and the engine's first settled bar decides.
 */
export function boxProblems(texts: BoxTexts, opening: Opening, facts: {
  readonly scale: number | null; readonly entryScaled: number | null; readonly direction: Direction | null; readonly bid: BidRead | null; readonly nowMs: number
}): Partial<Record<keyof BoxColumns, BoxProblem>> {
  const found: Partial<Record<keyof BoxColumns, BoxProblem>> = {}
  const { scale, entryScaled: entry } = facts
  const columns = boxColumns(texts, opening, scale)
  const level = columns.structural_cancel_price_scaled
  const typedLevel = texts.level?.trim() ?? ''
  if (typedLevel !== '' && level === null) found.structural_cancel_price_scaled = { key: 'unreadable', text: typedLevel }
  else if (level !== null && entry === null) found.structural_cancel_price_scaled = { key: 'needs-entry' }
  else if (level !== null && level === entry) found.structural_cancel_price_scaled = { key: 'equals-entry' }
  else if (level !== null && entry !== null && facts.bid !== null && facts.nowMs - facts.bid.atMs <= QUOTE_FRESH_MS && passedAlready(level, entry, facts.bid.bidScaled)) {
    found.structural_cancel_price_scaled = { key: 'passed', bid: shown(facts.bid.bidScaled, scale) }
  }
  const reason = reasonOf(texts.reason)
  if (reason !== null && level === null && found.structural_cancel_price_scaled === undefined) found.structural_cancel_reason = { key: 'reason-alone' }
  else if (reason !== null && reason.length > REASON_MAX_LENGTH) found.structural_cancel_reason = { key: 'reason-long' }
  if (texts.expiry.trim() !== '' && columns.plan_expiry_broker_minute === null) found.plan_expiry_broker_minute = { key: 'expiry' }
  const { rule } = invalidationOf(texts, opening, scale)
  const typedInv = texts.invLevel?.trim() ?? ''
  const holdsInv = typedInv !== '' || (texts.invLevel === null && opening.invalidation !== null)
  if (typedInv !== '' && rule !== null && columns.invalidation_level_scaled === null) found.invalidation_level_scaled = { key: 'unreadable', text: typedInv }
  else if (holdsInv && rule === null) found.invalidation_kind = { key: 'inv-kind' }
  const side = invalidationOffSide({ direction: facts.direction, entry_price_scaled: entry, invalidation_kind: columns.invalidation_kind, invalidation_level_scaled: columns.invalidation_level_scaled })
  if (side !== null && found.invalidation_level_scaled === undefined) found.invalidation_level_scaled = { key: 'inv-side', side }
  return found
}

/** What the closed box names — only the parts that hold a value. */
export interface BoxSummary {
  readonly level: string | null
  readonly expiry: string | null
  readonly invalidation: { readonly rule: InvalidationKind; readonly level: string } | null
}

export function boxSummary(texts: BoxTexts, opening: Opening, scale: number | null): BoxSummary {
  const columns = boxColumns(texts, opening, scale)
  const level = columns.structural_cancel_price_scaled
  const invLevel = columns.invalidation_level_scaled
  return {
    level: level === null || scale === null ? null : shown(level, scale),
    expiry: columns.plan_expiry_broker_minute === null ? null : brokerClockOf(columns.plan_expiry_broker_minute),
    invalidation: columns.invalidation_kind === null || invLevel === null || scale === null ? null : { rule: columns.invalidation_kind, level: shown(invLevel, scale) },
  }
}
