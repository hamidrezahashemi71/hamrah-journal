/** His clock beside the broker's (WRAP-3-LIVE item 2, D-763) — `FARSI_COPY_REVIEW.md` §87. */
const en = {
  /** Settings: the one choice, on by default. */
  label: 'Show local time',
  /** His clock's name: Tehran in Tehran's zone, «local» in any other. */
  zone: { tehran: 'Tehran', local: 'local' },
  /** A broker stamp's tooltip: the same instant on his clock. */
  tip: (clock: string, zone: string): string => `${clock} ${zone}`,
}

export default en
