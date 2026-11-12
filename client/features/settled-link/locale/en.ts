/** A #result's line to the #trade it closed (UX-8 B4, D-980). The time is the trade's own clock time, Latin. */
const en = {
  line: (time: string): string => `From the trade of ${time}`,
  go: 'Go to the trade',
}

export default en
