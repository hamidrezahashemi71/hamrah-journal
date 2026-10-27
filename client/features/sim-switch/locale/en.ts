/**
 * The simulator inside his journal's window (SIM-3) — `FARSI_COPY_REVIEW.md` §86, **PROPOSED**: the switch «کار |
 * شبیه‌ساز» (the brief's), the simulator's band, and its settings. Figures stay Latin (CLAUDE.md UX rule 5).
 */
const en = {
  switchLabel: 'Which journal',
  work: 'Work',
  sim: 'Simulator',
  title: 'Simulator',
  frameTitle: 'The simulator’s journal',
  settings: 'Settings',
  starting: 'Starting the simulator…',
  stopped: 'The simulator is off.',
  start: 'Start',
  refused: 'The simulator did not start:',
  retry: 'Try again',
  unreachable: 'Your journal’s server did not answer.',
  form: {
    title: 'Simulator settings',
    bars: 'Bar file (MetaTrader M1 export)',
    pick: 'Choose file…',
    barsMissing: 'There is no file at this path.',
    offset: 'Broker clock',
    winter: 'UTC+2 — winter',
    summer: 'UTC+3 — summer',
    /** A value in the file that is neither of the two, kept and shown as it is. */
    other: (minutes: string): string => `${minutes} min from UTC`,
    dst: 'FeneFX moves from UTC+3 to UTC+2 on the last Sunday of October. Choose the clock of the day you play.',
    account: 'The practice account is made for you on the first start.',
    save: 'Save',
    saved: 'Saved. A running simulator restarts on it.',
    close: 'Close',
    packs: 'Packs (JSON)',
    packsHint: 'Each pack: an id, its days as YYYY-MM-DD, and a name for one of your own.',
    packsSave: 'Save packs',
    packsSaved: 'Packs saved.',
  },
  /** The day picker (SIM-3 item 3). */
  day: {
    open: 'Day to play',
    title: 'Day to play',
    playing: 'Playing',
    hidden: 'Date hidden',
    earlier: 'Earlier month',
    later: 'Later month',
    random: 'Random day, date hidden',
    reading: 'Reading the bar file…',
    unread: 'The bar file could not be read:',
    packs: 'Packs',
    notInFile: 'not in the bar file',
    empty: 'No days yet — add them under Settings → Packs.',
    packNames: { trend: 'Trend days', range: 'Range days', news: 'News days', red: 'My red days' },
  },
}

export default en
