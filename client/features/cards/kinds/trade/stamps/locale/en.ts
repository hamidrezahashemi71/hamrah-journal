/**
 * A `#trade`'s entry stamps (GREEN-1, D-653) — `FARSI_COPY_REVIEW.md` §78, **APPROVED by the owner, 2026-10-21** (with
 * GREEN-1's plan). One muted line under the position line; a part that does not exist is left out, never dashed.
 */
const words = {
  session: { asia: 'Asia', london: 'London', overlap: 'London/New York overlap', new_york: 'New York' },
  toNyOpen: (minutes: number) => `${String(minutes)} min to the New York open`,
  tradeNo: (n: number) => `trade ${String(n)}`,
  streak: (marks: string) => `before: ${marks}`,
  mark: { W: 'win', L: 'loss', B: 'breakeven' },
  markJoin: ', ',
  planAge: (minutes: number) => `plan ${String(minutes)} min before entry`,
  noPlan: 'no plan',
  sinceLoss: (minutes: number) => `${String(minutes)} min after the last loss`,
  mood: (name: string) => `mood: ${name}`,
  /** EXEC-1 (D-710) — `FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan (2026-10-23): whether the order that opened it came from a plan. */
  entrySource: { PLAN_EXECUTOR: 'from plan', MANUAL: 'manual' },
  // SURVIVE-1 (§89, PROPOSED): «فردا» as the guard froze it when the position was first seen, and the setup lock.
  tomorrow: { yes: 'tomorrow: yes', at_risk: 'tomorrow: at risk', no: 'tomorrow: no', unknown: 'tomorrow: unknown' },
  setupOutside: 'setup off the list',
}

export default words
