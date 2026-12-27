/** Why the row's save is shut now (SCAN-2, D-1271) — pure. A pause first and alone: under it nothing else matters. The ceiling's own line says its reason, so it adds none. */
export function shutBy({ birth, paused, noPlan, expired, errors }: {
  /** What the day says of a new plan: a pause, or the last press's refusal by one. */
  readonly birth: string | null
  /** No new plan is made now. A refusal whose pause has ended since is a line, and shuts nothing. */
  readonly paused: boolean
  /** The ceiling says «پلن تازه نه». */
  readonly noPlan: boolean
  readonly expired: string | null
  /** What the form itself would refuse, in its words. */
  readonly errors: readonly string[]
}): { readonly is: boolean; readonly byCeiling: boolean; readonly lines: readonly string[] } {
  const own = [...new Set([...(expired === null ? [] : [expired]), ...errors])]
  return { is: paused || noPlan || own.length > 0, byCeiling: noPlan, lines: birth === null ? own : paused ? [birth] : [birth, ...own] }
}
