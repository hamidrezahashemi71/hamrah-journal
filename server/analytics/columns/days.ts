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
  ACTOR, // who played the row (SIM-4)
  // STATS-1A (D-895) — after `actor`, as every new column is (C6). The balance is SPEC §4's, by the day cards are filed under.
  { name: 'initial_balance', unit: UNIT.money, source: 'accounts.initial_balance_minor — the balance the account opened with', origin: 'derived', nullMeans: 'never empty' },
  { name: 'balance_start', unit: UNIT.money, source: 'dayLoss (server/domain/balance.ts): the opening balance + every balance effect filed under an earlier day — deposits included', origin: 'derived', nullMeans: 'never empty', rule: 'R5' },
  { name: 'pnl_day', unit: UNIT.money, source: 'dayLoss: Σ P/L of every card filed under the day — results, the trades’ own costs; never a deposit (D-340). Not `net`, which sums the day’s own trades however late they closed', origin: 'derived', nullMeans: 'never empty', rule: 'R5' },
  { name: 'balance_end', unit: UNIT.money, source: 'balance_start + every balance effect filed under the day — the balance the day closed on', origin: 'derived', nullMeans: 'never empty', rule: 'R5' },
  { name: 'r30_limit_bp', unit: UNIT.bp, source: 'account_guard_settings.prop_daily_dd_max_bp — R30, the firm’s daily drawdown, as Settings stand at this export', origin: 'derived', nullMeans: 'R30 is off' },
  { name: 'r30_basis', unit: 'equity_sod or balance_sod', source: 'account_guard_settings.prop_daily_dd_basis — what R30 is a percentage of, as Settings stand', origin: 'derived', nullMeans: 'never empty' },
  { name: 'r31_limit_bp', unit: UNIT.bp, source: 'account_guard_settings.prop_total_dd_max_bp — R31, the firm’s total drawdown, as Settings stand', origin: 'derived', nullMeans: 'R31 is off' },
  { name: 'r31_mode', unit: 'static or trailing', source: 'account_guard_settings.prop_total_dd_mode — below the initial balance, or below R8’s closed-balance peak', origin: 'derived', nullMeans: 'never empty' },
  // STATS-1B (D-906) — after `r31_mode` (C6); his rules as Settings stand, as R30/R31 above.
  { name: 'end_moods', unit: 'CALM … BORED, space-separated', source: 'account_guard_settings.end_moods — the moods that close his day (Q1, the sizing panel’s mood row), as Settings stand at this export', origin: 'derived', nullMeans: 'none set' },
  { name: 'reentry_gap_min', unit: UNIT.minutes, source: 'account_guard_settings.revenge_minutes — R5 «ورود زود پس از زیان», a new position this soon after a losing close, as Settings stand', origin: 'derived', nullMeans: 'R5 is off' },
]
