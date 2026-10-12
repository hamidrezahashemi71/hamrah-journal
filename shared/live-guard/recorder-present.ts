import type { GuardFacts } from './facts.ts'
import type { ReaderState } from './notify/plan-pushes.ts'

/**
 * **A recorder that is answering is a recorder that is there, even when it has written no event yet** (owner's
 * ruling, carried from INSTR-1 into UX-5, D-493 — it supersedes D-489's open half, and D-385 wherever that was read as
 * "no event file means no recorder").
 *
 * Until now "recorder present" was one thing only: a file named `events-<login>-*.csv` (`server/live/stop-moves.ts`).
 * The recorder creates that file when it has an event to write, and a stop set on the entry order writes none
 * (D-314) — so a recorder attached and running on an account that had not yet moved a stop read as "no recorder", and
 * the day view said «بدون ثبت‌کننده» with the recorder right there (his FeneFX, 2026-10-12).
 *
 * The recorder's other file settles it: `notify-reader-<login>.csv`, a heartbeat it rewrites every five seconds. Fresh
 * (`answering`, within `READER_FRESH_SECONDS`) means the EA is running on this login now. Running, and with no event
 * file, means it has seen no stop move: **read, and nothing widened** — R16 is available and silent.
 *
 * Only `answering` says so. A heartbeat that has gone `silent` is a recorder that was there and is not now, and no
 * heartbeat at all is `never`: both leave `none` as it was, and R16 says it is not available on this account.
 *
 * Still derived on every tick from what the folder holds, never a setting (D-398; D-385's own subject — which source
 * "stop when set" is read from — is untouched). Pure: the heartbeat's state is given, as the tick last read it.
 */
export function stopsGivenHeartbeat(stops: GuardFacts['stops'], reader: ReaderState): GuardFacts['stops'] {
  return stops.state === 'none' && reader === 'answering' ? { state: 'read', widenings: [] } : stops
}
