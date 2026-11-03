import { revisionFieldLabel } from '../../../shared/card-revisions/labels.ts'
import { valueText, type ValueContext } from '../../../shared/card-revisions/values.ts'
import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import type { RevisionChange } from '../../../shared/schemas/card-revision.ts'
import type { LiveChange } from '../../../shared/schemas/live-event.ts'
import { localDateTime } from '../../../shared/time.ts'

/**
 * **A line of a card's history, as words** (FIELD-1E, D-606) — pure, so the accordion's rules are tested without a
 * render: the field's own label, each side as the card shows such a value, «—» for an empty side, and long text cut at
 * 120 characters with «…», the whole of it kept for the tooltip.
 */
export const LONG_TEXT = 120
export { EMPTY_SIDE, valueText, type ValueContext } from '../../../shared/card-revisions/values.ts'
export const CUT = '…'

export interface SideText {
  /** As shown — cut to 120 characters. */
  readonly shown: string
  /** The whole of it, for the tooltip; null when nothing was cut. */
  readonly full: string | null
}

export interface ChangeLine {
  readonly field: string
  readonly label: string
  readonly from: SideText
  readonly to: SideText
}

export function changeLine(change: RevisionChange | LiveChange, kind: CardKindId, context: ValueContext): ChangeLine {
  return {
    field: change.field,
    label: revisionFieldLabel(change.field, kind, context.language),
    from: cut(valueText(change.field, change.from, context)),
    to: cut(valueText(change.field, change.to, context)),
  }
}

export function cut(text: string): SideText {
  const chars = Array.from(text)
  return chars.length <= LONG_TEXT ? { shown: text, full: null } : { shown: `${chars.slice(0, LONG_TEXT).join('')}${CUT}`, full: text }
}

/**
 * **When a save happened, as its line says it** — his clock's day and time, or the time alone while a random SIM day
 * is played (owner's ruling 2026-10-27, §86: HH:MM only under the veil; exports and the day review unchanged).
 */
export function revisionStamp(at: string, veiled: boolean): string {
  const shown = localDateTime(at)
  return veiled ? shown.slice(11) : shown
}
