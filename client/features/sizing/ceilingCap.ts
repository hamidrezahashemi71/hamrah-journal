import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import { sizeLeg } from '../../../shared/live-guard/pyramid-sizing.ts'
import type { SizingInput } from './sizingAnswer.ts'

/**
 * **The prop firm's ceilings cap the lots too** (PROP-2, D-678): a full stop-out of everything open, this leg included,
 * must breach neither R30 nor R31 today. Each ceiling's room is the guard's own (`prop-drawdown.ts`, `room_minor`), sized
 * here exactly as PROP-1's open-risk room is (D-649): `sizeLeg` at one commission side, never a second formula.
 *
 * **The tightest cap wins, and it is named** — PROP-1's open-risk limit among them. A ceiling whose room is not known
 * (a start equity that could not be read, an open risk that is not known) caps nothing and is said as unknown: no cap is
 * guessed, as PROP-1 rules for its own.
 *
 * **R32 is the fourth** (SURVIVE-1, D-777): the survival risk per trade — the strategy's worst drawdown fitted under the
 * prop's total limit — in money of the day's start balance, sized as the others are. It is never "full": it is a size,
 * not a room that runs out, so it caps and names itself and never refuses.
 */
export type CapKey = 'open-risk' | 'daily-dd' | 'total-dd' | 'survival'
export type CeilingKey = Exclude<CapKey, 'open-risk' | 'survival'>

export interface Cap {
  readonly key: CapKey
  readonly room_minor: number
  /** The most lots the room holds at this stop: 0 below the minimum lot, null until the entry and the stop are typed. */
  readonly volume_lots_hundredths: number | null
}

export interface CeilingCaps {
  /** The cap that binds — the fewest lots, or the least room while no stop is typed. Null when no cap is known. */
  readonly binding: Cap | null
  /** The ceilings that are set but whose room is not known. */
  readonly unknown: readonly CeilingKey[]
  /** The ceilings with no room left: the entry is not possible under them. */
  readonly full: readonly CeilingKey[]
}

/** The lots a room holds at this stop — 0 lots below the minimum, null with no stop typed or one on the wrong side. */
export function capLots(input: SizingInput, roomMinor: number): number | null {
  const { instrument, entryScaled, stopScaled, direction } = input
  if (instrument === null || entryScaled === null || stopScaled === null) return null
  if (direction === 'LONG' ? stopScaled >= entryScaled : stopScaled <= entryScaled) return null
  const sized = sizeLeg(instrument, entryScaled, stopScaled, roomMinor, input.sizing.commissions[input.symbol] ?? null, 10_000, 1)
  return sized.ok ? sized.volume_lots_hundredths : 0
}

const ceilingRooms = (drawdown: PropDrawdown): readonly { readonly key: CeilingKey; readonly room: number | null }[] => [
  ...(drawdown.daily === null ? [] : [{ key: 'daily-dd' as const, room: drawdown.daily.ceiling?.room_minor ?? null }]),
  ...(drawdown.total === null ? [] : [{ key: 'total-dd' as const, room: drawdown.total.room_minor }]),
]

/** Null when neither ceiling nor R32 is set: then the open-risk cap is PROP-1's alone, as it was. */
export function ceilingCaps(input: SizingInput, openRisk: Cap | null): CeilingCaps | null {
  const drawdown = input.propDrawdown ?? null
  const survival = input.sizing.survival ?? null
  const rooms = drawdown === null ? [] : ceilingRooms(drawdown)
  if (rooms.length === 0 && survival === null) return null
  const caps: Cap[] = [
    ...(openRisk === null ? [] : [openRisk]),
    ...rooms.flatMap(({ key, room }) => (room === null ? [] : [{ key, room_minor: room, volume_lots_hundredths: capLots(input, room) }])),
    ...(survival === null ? [] : [{ key: 'survival' as const, room_minor: survival.room_minor, volume_lots_hundredths: capLots(input, survival.room_minor) }]),
  ]
  return {
    binding: caps.reduce<Cap | null>((tightest, cap) => (tightest === null || tighter(cap, tightest) ? cap : tightest), null),
    unknown: rooms.filter(({ room }) => room === null).map(({ key }) => key),
    full: caps.flatMap((cap) => (isCeiling(cap.key) && (cap.room_minor <= 0 || cap.volume_lots_hundredths === 0) ? [cap.key] : [])),
  }
}

const isCeiling = (key: CapKey): key is CeilingKey => key === 'daily-dd' || key === 'total-dd'

/** Fewer lots binds; with no stop typed, the least room. A tie keeps the earlier — PROP-1's limit, the daily, the total, R32. */
function tighter(cap: Cap, than: Cap): boolean {
  if (cap.volume_lots_hundredths !== null && than.volume_lots_hundredths !== null) return cap.volume_lots_hundredths < than.volume_lots_hundredths
  return cap.room_minor < than.room_minor
}
