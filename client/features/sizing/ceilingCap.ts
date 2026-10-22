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
 */
export type CapKey = 'open-risk' | 'daily-dd' | 'total-dd'
export type CeilingKey = Exclude<CapKey, 'open-risk'>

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

/** Null when neither ceiling is set: then the open-risk cap is PROP-1's alone, as it was. */
export function ceilingCaps(input: SizingInput, openRisk: Cap | null): CeilingCaps | null {
  const drawdown = input.propDrawdown ?? null
  if (drawdown === null || (drawdown.daily === null && drawdown.total === null)) return null
  const rooms = ceilingRooms(drawdown)
  const caps: Cap[] = [
    ...(openRisk === null ? [] : [openRisk]),
    ...rooms.flatMap(({ key, room }) => (room === null ? [] : [{ key, room_minor: room, volume_lots_hundredths: capLots(input, room) }])),
  ]
  return {
    binding: caps.reduce<Cap | null>((tightest, cap) => (tightest === null || tighter(cap, tightest) ? cap : tightest), null),
    unknown: rooms.filter(({ room }) => room === null).map(({ key }) => key),
    full: caps.flatMap((cap) => (cap.key !== 'open-risk' && (cap.room_minor <= 0 || cap.volume_lots_hundredths === 0) ? [cap.key] : [])),
  }
}

/** Fewer lots binds; with no stop typed, the least room. A tie keeps the earlier — PROP-1's limit, then the daily. */
function tighter(cap: Cap, than: Cap): boolean {
  if (cap.volume_lots_hundredths !== null && than.volume_lots_hundredths !== null) return cap.volume_lots_hundredths < than.volume_lots_hundredths
  return cap.room_minor < than.room_minor
}
