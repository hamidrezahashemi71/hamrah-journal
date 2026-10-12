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
 * **One account's** (migration 0027, INSTR-1): a definition is the account's own — two brokers may quote one symbol at
 * two scales — so there is no list that is not an account's, and a new account's is empty until a symbol is defined.
 *
 * Read-only from here. A definition is written once, from the account's own terminal (`features/terminal/`).
 */
export async function readInstruments(accountId: string, signal: AbortSignal): Promise<Instrument[]> {
  return unwrap<Instrument[]>(await api.api.accounts[':id'].instruments.$get({ param: { id: accountId } }, { init: { signal } }))
}
