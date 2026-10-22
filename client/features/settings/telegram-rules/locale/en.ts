import type { RuleId } from '../../../../../shared/live-guard/facts.ts'

/** Which alerts go to Telegram, and how often (FIELD-1C) — `FARSI_COPY_REVIEW.md` §70, PROPOSED. */
const en = {
  title: 'Telegram: which alerts, how often',
  intro: 'Turning a rule off here stops only its Telegram message. The alert is still stored, shown on the day, and sent to Windows and the phone.',
  send: 'Send to Telegram',
  /** One short name per rule, as Settings lists them. R24 is his price alerts. */
  rules: {
    R1: 'Daily loss', R2: 'Entry after the daily limit', R3: 'No stop', R4: 'Risk per trade', R5: 'Entry soon after a loss',
    R6: 'Trades per day', R7: 'Outside your hours', R8: 'Drawdown', R9: 'Daily risk budget', R10: 'Add before break-even',
    R11: 'Risk of an add', R12: 'Max adds', R13: 'Profit lock', R13a: 'Stops below the profit lock', R13b: 'Entry after the profit lock',
    R14: 'Before the day ends', R15: 'Day start', R16: 'Stop moved away', R17: 'Trade still to do', R18: 'Day summary',
    R19: 'Automatic recording', R20: 'Both alternatives open', R21: 'Chart picture', R22: 'News ahead', R23: 'News window',
    R24: 'Price alert', R25: 'Against the day’s context', R26: 'No day context', R27: 'Open risk', R28: 'Floating loss',
    R29: 'Mood that ends the day', R30: 'Prop daily drawdown', R31: 'Prop total drawdown',
  } satisfies Record<RuleId, string>,
  repeat: 'Same alert again after (minutes)',
  repeatHint: 'The same alert for the same position — or the account — goes to Telegram once in this time, unless its figure changed. Level 3 always goes. 0 sends every one.',
  repeatError: 'Enter a whole number of minutes from 0 to 1440, like 30.',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',
  saveError: 'Not saved.',
  loadError: 'These settings could not be read.',
}

export default en
