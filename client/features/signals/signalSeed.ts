import { alignmentOf, currentContext } from '../../../shared/day-context/alignment.ts'
import { newsNear } from '../../../shared/day-context/weights.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { gradeByRule } from '../../../shared/plan-build/grade.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import type { CardSeed } from '../cards/index.ts'
import { panelLots, type BuildInputs } from '../plan-build/index.ts'

/**
 * **A #plan's seed from one shadow signal** (UX-11 item 29, D-1052). Pure: the signal as the journal keeps it, and what
 * the sizing panel reads — out comes the ordinary plan form's seed; nothing is saved (his save is the save, as
 * «ساخت پلن» on a scenario or a prep level). The signal stays a shadow (D-388): this reads it, never sends it.
 *
 *   side, E1, SL, TP, symbol   the signal's own — E1 is the entry; each price at the instrument's scale, or left
 *                              empty when it does not fit it (the plan's text still names the three)
 *   grade                      the rule's, from the call in force now and the news — as every plan but a prep level's
 *   lots                       the panel's own answer at that grade (`panelLots`) — never the signal's
 *   signal_id                  the link the create writes (`signal_plans`, 0080) — so the row offers no second
 */
export function signalSeed(signal: Signal, inputs: BuildInputs, body: string): CardSeed {
  const instrument = definitionFor(inputs.instruments, signal.symbol)
  // Integers only (rule 1): a scale is a power of ten, so a price moves to the instrument's by a whole factor — or, with
  // more decimals than the instrument quotes, is left for him to type.
  const atScale = (scaled: number): number | null => {
    if (instrument === null) return null
    const [from, to] = [signal.price_scale, instrument.price_scale]
    if (to % from === 0) return scaled * (to / from)
    if (from % to === 0 && scaled % (from / to) === 0) return Math.trunc(scaled / (from / to)) // exact: it divides
    return null
  }
  const [entry, stop, target] = [atScale(signal.e1_scaled), atScale(signal.sl_scaled), atScale(signal.tp_scaled)]
  const calls = inputs.weights.state === 'ready' ? inputs.weights.calls : []
  const news = inputs.weights.state === 'ready' ? newsNear(signal.symbol, inputs.weights.newsActive).state : 'unknown'
  const grade = gradeByRule(alignmentOf(signal.side, currentContext(calls)?.context ?? null), news).rule
  const lots = panelLots(inputs, { symbol: signal.symbol, direction: signal.side, entryScaled: entry, stopScaled: stop, targetScaled: target, grade })
  return {
    symbol: signal.symbol, direction: signal.side, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target,
    ...(lots === null ? {} : { volume_lots_hundredths: lots }),
    grade, body, signal_id: signal.id,
  }
}
