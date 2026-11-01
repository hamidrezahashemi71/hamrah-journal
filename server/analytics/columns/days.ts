import { ACTOR, UNIT, type ColumnDoc } from './column.ts'

/** `v_days` — one row per account and journal day holding at least one live card. */
export const DAY_COLUMNS: readonly ColumnDoc[] = [
  { name: 'account_id', unit: UNIT.id, source: 'cards.account_id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'mode', unit: UNIT.mode, source: 'accounts.account_type: SIM is SIM, every other type WORK (SIM-D3)', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'currency', unit: UNIT.currency, source: 'accounts.currency — the unit of every money column of the row', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'journal_day', unit: UNIT.day, source: 'cards.day — his LOCAL calendar day; --from/--to filter on it', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'trades_n', unit: UNIT.count, source: 'tradeFacts (server/domain/day-review/trades.ts): #trade cards of the day', origin: 'derived', nullMeans: 'never empty' },
  { name: 'closed_n', unit: UNIT.count, source: 'tradeFacts: of those, the closed ones', origin: 'derived', nullMeans: 'never empty' },
  { name: 'net', unit: UNIT.money, source: 'tradeFacts: Σ net of the day\'s closed trades — the measure of record (R5)', origin: 'derived', nullMeans: 'no trade of the day is closed', rule: 'R5' },
  { name: 'r_sum', unit: UNIT.r, source: 'tradeFacts: Σ r of the day\'s trades that have one. Context only: it can differ from net in SIGN (R5)', origin: 'derived', nullMeans: 'no trade of the day has an r', rule: 'R5' },
  { name: 'r_n', unit: UNIT.count, source: 'tradeFacts: how many trades r_sum adds up — fewer than closed_n when one has no stop', origin: 'derived', nullMeans: 'never empty', rule: 'R5' },
  { name: 'mood_first', unit: 'CALM … BORED', source: 'day_moods: his first mood of the day', origin: 'frozen', nullMeans: 'no mood set that day' },
  { name: 'mood_last', unit: 'CALM … BORED', source: 'day_moods: his last mood of the day', origin: 'frozen', nullMeans: 'no mood set that day' },
  { name: 'day_end_by', unit: 'TWO_TRADES, MOOD_GATE, TIME, MISSED_URGE, BUDGET or MANUAL', source: 'day_ends.ended_by — «پایان روز», why he ended it', origin: 'frozen', nullMeans: 'he did not end the day' },
  { name: 'day_end_at', unit: UNIT.utc, source: 'day_ends.ended_at', origin: 'frozen', nullMeans: 'he did not end the day' },
  ACTOR, // who played the row (SIM-4) — last, as every new column is (C6)
]
