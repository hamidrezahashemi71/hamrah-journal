/**
 * **A line of figures, as pairs** (GUARD-BOX-1 C1, D-1139; UI_DESIGN_SYSTEM §4 «The pair») — each figure with its name, in
 * the order the language reads them: «افت 9.78%» name first, «20 روز ترند» figure first; a figure with no name of its own
 * («−0.35R» after the gap's money) stands alone. The line draws each figure in its own left-to-right isolate, so its sign
 * and its unit stay with it (P1), and puts a gap between pairs where §107's sentence had « · ».
 */
export interface Pair {
  readonly name: string
  readonly figure: string
  readonly order: 'name-first' | 'figure-first'
}
