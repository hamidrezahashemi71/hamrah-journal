/**
 * «افزودن سناریو» on a hand-written #analysis, and the rows a scenario is drawn as (UX-7 item 8) — `FARSI_COPY_REVIEW.md`
 * §101, PROPOSED with the UX-7 plan and approved with it. The symbol, side and price labels are the position's own
 * (`risk/locale`, §4), so a scenario and a plan name the same boxes the same way.
 */
const en = {
  add: 'Add a scenario',
  remove: 'Remove the scenario',
  legend: 'Scenario',
  /** Not the position's «Entry»: on an #analysis that is the body's own label (R8), and one form names one box once. */
  entry: 'Entry price',
  trigger: 'Trigger',
  invalidation: 'Invalidation',
  grade: 'Grade (optional)',
  /** The empty boxes, by their labels, in his order. */
  incomplete: (fields: string): string => `The scenario is incomplete: ${fields} empty.`,
  list: ', ',
  rows: {
    trigger: (line: string): string => `Trigger: ${line}`,
    invalidation: (line: string): string => `Invalidation: ${line}`,
    grade: (grade: string): string => `Grade: ${grade}`,
  },
}

export default en
