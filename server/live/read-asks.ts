/**
 * **«خواندن دوباره»'s asks, counted per account** (GUARD-READ-1 G1, D-1147) — in memory, the guard's own: a restart starts
 * every count again at 0, so a page still waiting on an older count stays «هنوز خوانده نشد» until he presses again — never a
 * false «خوانده شد».
 *
 * **"Done" is a count, never a time** (the plan's B1): on the simulator's standing minute or a clock stepped back, a time
 * says "read" when nothing was. Three counts, each only ever rising:
 *
 * - `asked` — his presses. **Raised only while no ask is outstanding** (B2): a press joins the ask that waits, so two
 *   presses before the next read cost one read. One exception, by design: while a read is on its way (the ~1.5 s inside the
 *   connector) the ask it took is not joined — that read was asked before the press (data-integrity-reviewer's major on the
 *   plan's delta 3) — so the press raises a new count, which the next read takes.
 * - `taken` — the asked count the latest read took, set at the moment it is sent, before anything is awaited; `sending`
 *   while it is on its way.
 * - `done` — the asked count of the latest read that LANDED and was not reported disconnected, with its moment (`doneAtMs`,
 *   the deals read's own `atMs`). The page counts a press read when `done ≥` its count.
 *
 * `heldAtMs`: when a read answered no ask though one was owed — one that landed reported disconnected (B6; kept as any
 * read, EXEC-SENT-1 untouched), or one made for the ask alone that did not land (`deals-cache.ts`). The ask alone then
 * forces no read for `RETRY_FAILED_READ_MS`: never a read every tick (B2). Only the ask is held; the ends and the due
 * moments read as before.
 */
export interface AskCounts {
  readonly asked: number
  readonly taken: number
  readonly done: number
  /** When the read that set `done` was asked for; null before any read landed. */
  readonly doneAtMs: number | null
  /** When a read last answered no ask that was owed; null once a read landed connected. */
  readonly heldAtMs: number | null
  /** A read is on its way: sent, not yet back. */
  readonly sending: boolean
}

export interface ReadAsks {
  /** His press: the count a read must reach to answer it — the one still waiting, or a new one. */
  ask(accountId: string): number
  of(accountId: string): AskCounts
  /** A read is sent now: it takes every ask raised so far. The count it took. */
  take(accountId: string): number
  /** The read sent is back, whatever it brought. */
  settled(accountId: string): void
  /** The read that took `count` landed, connected (or saying nothing of it): done rises to it, at `atMs`. */
  answered(accountId: string, count: number, atMs: number): void
  /** A read answered no ask that was owed, at `nowMs`: the ask alone forces no read for a minute. */
  held(accountId: string, nowMs: number): void
}

const NONE: AskCounts = { asked: 0, taken: 0, done: 0, doneAtMs: null, heldAtMs: null, sending: false }

export function createReadAsks(): ReadAsks {
  const counts = new Map<string, AskCounts>()
  const of = (accountId: string): AskCounts => counts.get(accountId) ?? NONE
  const set = (accountId: string, next: Partial<AskCounts>): AskCounts => {
    const counted = { ...of(accountId), ...next }
    counts.set(accountId, counted)
    return counted
  }
  return {
    ask(accountId) {
      const { asked, taken, done, sending } = of(accountId)
      const waiting = sending ? asked > taken : asked > done
      return waiting ? asked : set(accountId, { asked: asked + 1 }).asked
    },
    of,
    take: (accountId) => set(accountId, { taken: of(accountId).asked, sending: true }).taken,
    settled(accountId) {
      set(accountId, { sending: false })
    },
    answered(accountId, count, atMs) {
      set(accountId, { done: Math.max(of(accountId).done, count), doneAtMs: atMs, heldAtMs: null })
    },
    held(accountId, nowMs) {
      set(accountId, { heldAtMs: nowMs })
    },
  }
}
