import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { PlanFill } from '../../../shared/terminal-fill.ts'

/**
 * **What the card dialog is asked to open when a fill control is pressed** — the mirror of
 * `record.ts`'s `RecordTarget`, and pure for the same reason.
 *
 * Like that one, it **names no kind**. The kind is read off the registry from the namespace the row came
 * from (`kindFilledFrom`), so a `DEAL:` row opening a `#trade` in a later session needs no edit here and
 * no `switch` anywhere — rule 7, and `no-kind-literals.test.ts` would refuse the alternative.
 */
export interface FillTarget {
  readonly mode: 'fill'
  /** The kind being written — read off the registry, never spelled here. */
  readonly kind: CardKindId
  /** The numbers, the ticket and the source. The form shows them; he saves them. */
  readonly fill: PlanFill
}

/**
 * The dialog target for this fill, or null when no kind takes rows of that namespace.
 *
 * `null` is unreachable from the panel today — it only offers rows whose namespace a kind claims — but it
 * is the honest return rather than a throw: the registry is the authority, and a caller that asks about a
 * namespace nothing takes deserves "nothing takes it", not a crash.
 */
export function fillTargetFor(fill: PlanFill): FillTarget | null {
  // Named `filled`, not `kind`: in this codebase `kind` means *card kind*, and the lint rule guarding
  // the registry rightly objects to a comparison on a binding of that name. `record.ts` reads the same
  // way for the same reason.
  const filled = kindFilledFrom(fill.namespace)
  return filled === null ? null : { mode: 'fill', kind: filled.id, fill }
}
