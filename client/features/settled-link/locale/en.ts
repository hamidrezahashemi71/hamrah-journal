/**
 * A #result's line to the #trade it closed (UX-8 B4, D-980), and a #plan's and a #trade's lines to each other (UX-9 4d,
 * D-1012). The time is the other card's own clock time, Latin.
 */
const en = {
  line: (time: string): string => `From the trade of ${time}`,
  go: 'Go to the trade',
  planTrade: (time: string): string => `Filled: the trade of ${time}`,
  tradePlan: (time: string): string => `From the plan of ${time}`,
  goPlan: 'Go to the plan',
}

export default en
