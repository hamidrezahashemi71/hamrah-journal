import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'
import { LINK_SOURCE_KIND_IDS } from './open-plans.ts'

/**
 * **«نمایش روی چارت» on a live #plan** (PLAN-LINES-1, migration 0065, D-961) — the one writer of `cards.show_on_chart`.
 * ★'s shape (`card-star.ts`): one press, no confirm, and **not a card edit** — `updated_at` stays, no revision is
 * written, a sync's fingerprint of the card is untouched. Which kinds take it is the registry's answer — the kinds a
 * trade is recorded from (`LINK_SOURCE_KIND_IDS`, read off `linkedFrom`), never a kind named here; the table's CHECK
 * holds the same. A card in the bin, another kind, or none: null (the route's 404).
 *
 * The mark is only a wish: whether a marked plan is drawn is derived on every tick of the loop (open = `listOpenPlans`,
 * `server/plan-lines/pass.ts`), so a withdrawn or filled plan keeps its mark and draws nothing.
 *
 * **Two hands write it** (UX-11 item 2, D-1031): his press, and the executor's pass as the plan's order moves — placed,
 * on; expired, cancelled or removed by its price with no other order of the plan live, off (`followChart`). The same
 * statement either way: no revision, no edit.
 */
export function setShowOnChart(db: Db, cardId: string, on: boolean): Card | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his mark never lands on a mechanical card (SIM-4)
  const kinds = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')
  const changed = db
    .prepare(`UPDATE cards SET show_on_chart = ? WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}`)
    .run(on ? 1 : 0, cardId, ...LINK_SOURCE_KIND_IDS)
  return changed.changes === 0 ? null : getCard(db, cardId)
}
