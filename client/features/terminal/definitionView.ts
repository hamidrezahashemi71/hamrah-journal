import type { DefinitionRefusal } from '../../../shared/instrument-definition.ts'
import { decimalsFor } from '../../../shared/price.ts'
import type { SpecReading } from '../../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { DefinitionAnswer } from '../../../server/http/instrument-define.ts'

/**
 * **What the "define this symbol" question shows, worked out from the server's answer** (INSTR-1). Pure: the
 * component draws one of five states and decides nothing.
 *
 * It restates no rule — whether a definition may be written is `shared/instrument-definition.ts`'s, asked by the
 * server. This only names, for the screen, which of the terminal's two derivations of the multiplier the stored
 * figure is, so he can see both numbers and the deal that chose between them (D-259).
 */

export interface DefinitionFacts {
  readonly symbol: string
  /** The journal account the definition would be written on — the one linked to the login that answered. */
  readonly account: string
  readonly priceScale: number
  readonly decimals: number
  /** Account-currency minor units per 1.00 price unit per 1.00 lot: the figure that would be stored. */
  readonly valueMinor: number
  /** Null when the terminal's two derivations agree; else both, which one a closed deal proved, and that deal. */
  readonly derivations: {
    readonly fromTickMinor: number
    readonly fromContractMinor: number
    readonly picked: 'tick-value' | 'contract-size'
    readonly ticket: string
  } | null
  readonly lotStep: number
  readonly minLot: number
  readonly maxLot: number
  readonly server: string
  readonly login: number
  readonly currency: string
}

export type DefinitionView =
  /** The terminal did not describe the symbol: absent, unreadable, or figures it could not convert. */
  | { readonly state: 'terminal'; readonly reading: Exclude<SpecReading, { state: 'present' }> }
  /** It answered from a login no journal account is linked to, so there is no account to define it for. */
  | { readonly state: 'unlinked'; readonly login: number }
  /** The account already defines it, and a definition is written once. */
  | { readonly state: 'standing'; readonly account: string; readonly instrument: Instrument }
  | { readonly state: 'refused'; readonly refusals: readonly DefinitionRefusal[]; readonly currency: string }
  | { readonly state: 'offer'; readonly facts: DefinitionFacts }

export function definitionView(answer: DefinitionAnswer): DefinitionView {
  const { reading, account, standing, definition } = answer
  if (reading.state !== 'present') return { state: 'terminal', reading }
  const { spec } = reading
  if (account === null) return { state: 'unlinked', login: spec.account_login }
  if (standing !== null) return { state: 'standing', account: account.name, instrument: standing }
  // Present, linked, nothing standing and nothing judged: not an answer this server gives. Said as unreadable, never guessed at.
  if (definition === null) return { state: 'terminal', reading: { state: 'unreadable', detail: 'no definition was judged' } }
  if (definition.state === 'refused') return { state: 'refused', refusals: definition.refusals, currency: spec.account_currency }

  const { figures } = definition
  return {
    state: 'offer',
    facts: {
      symbol: answer.symbol,
      account: account.name,
      priceScale: figures.price_scale,
      decimals: decimalsFor(figures.price_scale),
      valueMinor: figures.value_per_unit_minor,
      derivations: definition.state === 'from-terminal' ? null : {
        fromTickMinor: spec.value_per_unit_minor,
        fromContractMinor: spec.contract_value_per_unit_minor,
        picked: figures.value_per_unit_minor === spec.value_per_unit_minor ? 'tick-value' : 'contract-size',
        ticket: definition.fill.ticket,
      },
      lotStep: figures.lot_step,
      minLot: figures.min_lot,
      maxLot: spec.max_lot,
      server: spec.server,
      login: spec.account_login,
      currency: spec.account_currency,
    },
  }
}
