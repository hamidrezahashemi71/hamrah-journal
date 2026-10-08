import { createHash } from 'node:crypto'

import type { DaySyncProposal } from '../../shared/day-sync/proposal.ts'

/**
 * **What he saw, as one string the apply can compare** (day 23A-2, D-322).
 *
 * The preview and the apply are two reads of MetaTrader and two reads of the journal, seconds or minutes apart.
 * The apply recomputes the proposal from its own reads and writes only if it is the proposal he confirmed —
 * a deal recorded by hand in between, an order cancelled, a hand-written twin edited, all change the hash and
 * turn the write into a 409 with the new preview. It never trusts rows a client sends back.
 *
 * Pure and deterministic: the proposal is built in a fixed key order by `proposeDaySync`, so the same facts
 * always serialise to the same text. `node:crypto` is a function here, not I/O.
 */
export function daySyncFingerprint(proposal: DaySyncProposal): string {
  return createHash('sha256').update(JSON.stringify(proposal)).digest('hex')
}
