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
  /** Settings → «حساب» → «قوانین روز» (D-668). */
  settings: {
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
    firstTouchHint: 'Shown with ⚠ in the plan form when you pick «first touch». It only warns.',
    firstTouchError: 'Write one line of 1 to 120 characters.',
    missedUrge: 'Minutes of «an urge to make it back?» after a missed play',
    missedUrgeHint: 'For this many minutes after «missed», the sizing panel shows ⚠ «an urge to make it back?». 0 is off.',
    missedUrgeError: 'Enter a whole number from 0 to 240, e.g. 60.',
    // §186 — SIZE-CEIL-1 (D-1251): the four figures of a new plan's ceiling, each named by the setting it saves.
    ceiling: {
      plan_min_bp: {
        label: 'Least risk for a new plan (%)',
        hint: 'Of the balance at the start of the broker’s day. When the ceiling is below this, there is no new plan. Empty is off.',
        error: 'Enter a percentage from 0.01 to 100.00, like 0.10 — or leave it empty to switch it off.',
      },
      day_stop_losses: {
        label: 'Losing trades that end the day for new plans',
        hint: 'Counted over the broker’s day, on every symbol. The two halves of one plan that close together count once (the next box). Empty is off.',
        error: 'Enter a whole number from 1 to 99, like 2 — or leave it empty to switch it off.',
      },
      day_stop_group_seconds: {
        label: 'Two losses count as one when they close within (seconds)',
        hint: 'Only for losing trades of one symbol and one direction. 0 counts each one on its own.',
        error: 'Enter a whole number from 0 to 3600, like 60.',
      },
      week_kill_r_hundredths: {
        label: 'Weekly loss that stops a symbol (R)',
        hint: 'When a symbol’s week reaches minus this many R, it takes no new plan until Monday, 00:00 broker. Empty is off.',
        error: 'Enter a number from 0.01 to 1000.00, like 4.00 — or leave it empty to switch it off.',
      },
    },
    loadError: 'The day rules could not be read.',
    saveError: 'Not saved — try again.',
  },
  /** §162 — the eye of one account's hidden balance on «آمار» and in the reconcile dialog (D-1144): the header eye's words. */
  eye: { show: 'Show balance', hide: 'Hide balance' },
}

export default en
