import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * The instruments a position can be priced against.
 *
 * **The form cannot work without this.** `4394.12` becomes `439412` only if something says gold is
 * quoted to two decimals, and the lot size needs `value_per_unit_minor`, `lot_step` and `min_lot`
 * as well — all four live in the `instruments` row (§4).
 *
 * Read-only from here. Editing them is §15's dialog, a separate feature with its own session.
 */
export async function readInstruments(signal: AbortSignal): Promise<Instrument[]> {
  return unwrap<Instrument[]>(await api.api.instruments.$get(undefined, { init: { signal } }))
}
