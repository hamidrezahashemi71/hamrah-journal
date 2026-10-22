import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import { MOODS, type Mood } from '../../../../shared/schemas/day-mood.ts'

const short = Object.fromEntries(MOODS.map((mood) => [mood, shortMoodName(mood, 'en')])) as Readonly<Record<Mood, string>>

/**
 * GREEN-2's day rules on screen — `FARSI_COPY_REVIEW.md` §79, the owner's brief of 2026-10-21 (the banner's sentence
 * is his words). A mood is said by the name before its label's «/» (`shortMoodName`).
 */
const en = {
  short,
  /** Q1's banner, on every view until the broker's day rolls over. */
  banner: (mood: string): string => `Mood logged: ${mood} — per rule Q1 the day is over`,
  /** The sizing panel's gate row. */
  gateRow: (mood: string): string => `✖ Q1 — mood ${mood} logged; the day is over`,
  /** The day review's line: his looks at the hidden balance that day, in this browser. */
  reveals: 'Times the balance was looked at',
  /** Settings → «حساب» → «قوانین روز» (D-668). */
  settings: {
    title: 'Account',
    intro: 'Rules of one account’s trading day. They warn; nothing is ever blocked.',
    account: 'Account',
    noAccount: 'No account yet.',
    /** PROP-2 (§80): an archived account in the picker, after the open ones. */
    archived: (name: string): string => `${name} (archived)`,
    dayRules: 'Day rules',
    maxTrades: 'Max trades per day',
    maxTradesHint: 'A pyramid is one trade. The strip counts them; the last one is the day’s end. Empty is off.',
    maxTradesError: 'Enter a whole number from 1 to 1000, like 2 — or leave it empty to switch the rule off.',
    endMoods: 'Moods that end the day',
    endMoodsHint: 'Logging one of these closes the day under rule Q1, until the broker’s day rolls over. None ticked is off.',
    balance: 'Show the balance during the day',
    balanceHint: 'Default: off for a prop account. Off, the balance and today’s money read ••••; R, the budget in %, open risk and floating stay.',
    firstTouch: 'The «first touch» warning',
    firstTouchHint: 'Shown with ⚠ in the sizing panel when you pick «first touch». It only warns.',
    firstTouchError: 'Write one line of 1 to 120 characters.',
    missedUrge: 'Minutes of «an urge to make it back?» after a missed setup',
    missedUrgeHint: 'For this many minutes after «missed», the sizing panel shows ⚠ «an urge to make it back?». 0 is off.',
    missedUrgeError: 'Enter a whole number from 0 to 240, e.g. 60.',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    loadError: 'The day rules could not be read.',
    saveError: 'Not saved — try again.',
  },
}

export default en
