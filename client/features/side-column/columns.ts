/**
 * **Which of the day page's three columns are drawn, for the columns he hid, at a width** (COL-HIDE-1, D-1205; his words of
 * 2026-12-15 17:00: "each of these sections — right, left and middle — can be hidden, so the other two take the whole width
 * of the page"). The clock column before the day, the day, the side column after it.
 *
 * His choice is the set he hid — never all three. **A column is drawn where it has its room, measured on the columns he
 * left shown**: the day, beside a side column, its present `--column-max`; a side column `--feed-room`; every column he hid
 * a strip of `--column-strip`, counted in the room. With nothing hidden the page is today's exactly: no rule here, the
 * width alone decides (`useSideColumnFits`, `useStartColumnFits`). With something hidden, what is drawn takes the whole
 * width — the day has no maximum, and two side columns without the day share it. On a phone, or where what he left shown
 * cannot be drawn, the page is today's too and nothing is offered: his choice is kept, not applied.
 *
 * Pure: the width is the room beside the navigation rail, measured by the page; the sizes are its tokens.
 */
export const DAY_COLUMNS = ['clock', 'day', 'side'] as const
export type DayColumn = (typeof DAY_COLUMNS)[number]

export interface ColumnSizes {
  /** `--column-max`: what the day keeps beside a side column. */
  readonly day: number
  /** `--feed-room`: a side column's room — its width and a gap either side. */
  readonly room: number
  /** `--column-strip`: what a hidden column leaves. */
  readonly strip: number
}

export interface ColumnsPlan {
  /** His choice shapes the page here. False: today's page, the width alone deciding. */
  readonly applied: boolean
  /** The controls are offered: never on a phone, nor where what he left shown cannot be drawn. */
  readonly offered: boolean
  /** Whether a column may be drawn. Not applied: every one, the width deciding as today. Applied: what has its room. */
  readonly allows: Readonly<Record<DayColumn, boolean>>
  /** The columns he hid, each leaving a strip at its place, in inline order — only where applied. */
  readonly strips: readonly DayColumn[]
  /** Applied: the room before and after the day (or its strip), in px — a drawn column's room, a strip, or nothing. */
  readonly around: { readonly start: number; readonly end: number } | null
  /** A shown column's control may hide it: offered, and not the last column he left shown. */
  readonly canHide: Readonly<Record<DayColumn, boolean>>
}

const EVERY: Readonly<Record<DayColumn, boolean>> = { clock: true, day: true, side: true }
const NONE: Readonly<Record<DayColumn, boolean>> = { clock: false, day: false, side: false }

/** Today's page: nothing of his choice applied, the width alone deciding. */
const today = (offered: boolean): ColumnsPlan => ({ applied: false, offered, allows: EVERY, strips: [], around: null, canHide: offered ? EVERY : NONE })

/** The rooms of the side columns he left shown, or null where they cannot all be drawn. */
function sideRooms(shown: readonly DayColumn[], room: number, sizes: ColumnSizes): Partial<Record<DayColumn, number>> | null {
  const sides = shown.filter((column) => column !== 'day')
  if (shown.includes('day')) {
    // Beside the day, at most one side column is shown here (both and the day is nothing hidden): it has its room or is not drawn.
    const [side] = sides
    return side === undefined || room < sizes.day + sizes.room ? {} : { [side]: sizes.room }
  }
  // The day hidden: what is left shares the whole room, each at least a side column's — together, or the page is today's.
  if (sides.length === 0 || room < sizes.room * sides.length) return null
  const first = Math.floor(room / sides.length)
  return Object.fromEntries(sides.map((side, index) => [side, index === sides.length - 1 ? room - first * (sides.length - 1) : first]))
}

export function columnsPlan(hidden: ReadonlySet<DayColumn>, width: number, phone: boolean, sizes: ColumnSizes): ColumnsPlan {
  const shown = DAY_COLUMNS.filter((column) => !hidden.has(column))
  if (phone) return today(false)
  if (shown.length === DAY_COLUMNS.length || shown.length === 0) return today(true)
  const hiddenOnes = DAY_COLUMNS.filter((column) => hidden.has(column))
  const rooms = sideRooms(shown, width - sizes.strip * hiddenOnes.length, sizes)
  if (rooms === null) return today(false)
  const edge = (column: DayColumn): number => rooms[column] ?? (hidden.has(column) ? sizes.strip : 0)
  const hideable = (column: DayColumn): boolean => shown.includes(column) && shown.length > 1
  return {
    applied: true,
    offered: true,
    allows: { clock: rooms.clock !== undefined, day: shown.includes('day'), side: rooms.side !== undefined },
    strips: hiddenOnes,
    around: { start: edge('clock'), end: edge('side') },
    canHide: { clock: hideable('clock'), day: hideable('day'), side: hideable('side') },
  }
}

/** His choice after a press on a column's control: hidden or shown again — never all three hidden. */
export function toggled(hidden: ReadonlySet<DayColumn>, column: DayColumn): ReadonlySet<DayColumn> {
  const next = new Set(hidden)
  if (next.has(column)) next.delete(column)
  else next.add(column)
  return next.size === DAY_COLUMNS.length ? hidden : next
}
