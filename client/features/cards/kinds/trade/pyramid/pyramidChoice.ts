import type { Card } from '../../../../../../shared/schemas/card.ts'

/**
 * **Which pyramids a `#trade`'s form may name, and how the two boxes become the two columns** (5L-B2; Addendum B §7:
 * the sync's proposal is his to correct). Pure, and validation only: which trades are legs of one pyramid is the
 * sync's to propose from the deals (`shared/pyramids.ts`) — nothing here works that out.
 *
 * A pyramid is named by the `DEAL:` ticket of its first leg's opening deal, so the choices are tickets:
 *
 * - `own` — this trade begins a pyramid: its own opening deal's ticket. Only a trade filled from a deal has one.
 * - `other` — another trade of the day on the same symbol and side: the pyramid it is a leg of, or begins.
 * - `kept` — the pyramid the card already names, when no card of the day stands for it (its first leg is on another day).
 */
export interface PyramidOption {
  /** The `DEAL:` ticket the column would hold. */
  readonly value: string
  readonly from: 'own' | 'other' | 'kept'
  /** When the trade that stands for the pyramid happened — the option's label. Null for `own` and `kept`. */
  readonly occurred_at: string | null
}

type Leg = Pick<Card, 'id' | 'symbol' | 'direction' | 'mt5_ticket' | 'pyramid_id' | 'occurred_at' | 'deleted_at'>

const isDeal = (ticket: string | null): ticket is string => ticket?.startsWith('DEAL:') === true

export function pyramidOptions(
  card: Pick<Card, 'id' | 'mt5_ticket' | 'pyramid_id'> | undefined,
  position: { readonly symbol: string | null; readonly direction: string | null },
  dayCards: readonly Leg[],
): PyramidOption[] {
  const options: PyramidOption[] = []
  if (isDeal(card?.mt5_ticket ?? null)) options.push({ value: card?.mt5_ticket ?? '', from: 'own', occurred_at: null })

  // A card with a symbol, a side and a deal's ticket is a filled trade: read off its columns, never off its kind.
  const others = dayCards.filter((one) =>
    one.id !== card?.id && one.deleted_at === null && position.symbol !== null && one.symbol === position.symbol && one.direction === position.direction)
  for (const one of others) {
    const value = one.pyramid_id ?? one.mt5_ticket
    if (!isDeal(value) || options.some((option) => option.value === value)) continue
    // Named by its first leg when that card is on this day, otherwise by the leg that is.
    const first = others.find((leg) => leg.mt5_ticket === value) ?? one
    options.push({ value, from: 'other', occurred_at: first.occurred_at })
  }

  const held = card?.pyramid_id ?? null
  if (held !== null && !options.some((option) => option.value === held)) options.push({ value: held, from: 'kept', occurred_at: null })
  return options
}

/** The leg box's text for a pyramid just chosen: 1 for his own, 2 — the first add — for another's. His to change. */
export function legFor(option: PyramidOption | undefined): string {
  return option === undefined ? '' : option.from === 'own' ? '1' : '2'
}

export type PyramidColumns = { readonly pyramid_id: string | null; readonly leg_index: number | null }

/**
 * The two boxes as the two columns — both, or neither. `null` when the leg box holds something that is not a leg
 * number: the save is refused at that box, never written with a guess.
 */
export function pyramidColumns(pyramid: string, leg: string): PyramidColumns | null {
  if (pyramid === '') return { pyramid_id: null, leg_index: null }
  const trimmed = leg.trim()
  if (!/^[1-9][0-9]?$/.test(trimmed)) return null
  return { pyramid_id: pyramid, leg_index: Number(trimmed) }
}
