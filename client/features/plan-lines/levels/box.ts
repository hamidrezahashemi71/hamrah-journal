import { parseLevels, type LineReading } from '../../../../shared/chart-levels/parse.ts'
import type { ChartLevelsWrite } from '../../../../shared/schemas/chart-level.ts'

/** One level to add, as the write takes it — its id made here, so a retry after a lost answer adds nothing twice. */
export type LevelAdd = ChartLevelsWrite['add'][number]

/** A line the box keeps — read as no level — and why. */
export type KeptLine = Extract<LineReading, { read: 'heading' } | { read: 'unread' }>

/**
 * **What one press of the box does** (CHART-1, the plan's §2.1; D-1133) — pure: the box's text read at the symbol's own
 * scale, with the room the file has left, into the levels to add and what stays. **The box then holds only the lines it
 * did not read** — an unread line, and a heading — in his order and as he wrote them, each with its reason under it; a
 * line with content is never dropped silently (scope-warden's never-cut). Blank lines leave nothing.
 */
export interface BoxPress {
  readonly adds: readonly LevelAdd[]
  readonly kept: readonly KeptLine[]
  /**
   * The box's text after the press: the kept lines, one per line, **and a line break after the last** — the caret lands
   * on a line of its own, so his next paste never glues its first row onto a kept heading (the review of commit 9).
   */
  readonly text: string
}

export function boxPressOf(text: string, priceScale: number, room: number, newId: () => string): BoxPress {
  const readings = parseLevels(text, { priceScale, room: Math.max(0, room) })
  const adds: LevelAdd[] = []
  const kept: KeptLine[] = []
  for (const reading of readings) {
    if (reading.read === 'levels') {
      for (const level of reading.levels) {
        adds.push({ id: newId(), price_scaled: level.price_scaled, upper_scaled: level.upper_scaled, price_scale: priceScale, label: level.label, kind: level.kind })
      }
    } else {
      kept.push(reading)
    }
  }
  return { adds, kept, text: kept.length === 0 ? '' : `${kept.map((line) => line.text).join('\n')}\n` }
}

/** The box after a press that did not reach the journal: his whole text, untouched (UX rule 4 — nothing is lost). */
export function unsavedBox(text: string): BoxPress {
  return { adds: [], kept: [], text }
}
