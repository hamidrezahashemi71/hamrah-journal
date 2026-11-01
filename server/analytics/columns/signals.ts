import { ACTOR, UNIT, type ColumnDoc } from './column.ts'

const PRICE = 'at the signal\'s own price_scale, as it was found'

/**
 * `v_signals` — one row per SP2L shadow signal SIG-A kept (0052), with Claude's blind quality label (0053, D-860): the
 * other population STATS-1 compares labels on. Every column is the row as kept, never recomputed.
 */
export const SIGNAL_COLUMNS: readonly ColumnDoc[] = [
  { name: 'signal_id', unit: UNIT.id, source: 'signals.id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'account_id', unit: UNIT.id, source: 'signals.account_id', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'mode', unit: UNIT.mode, source: 'accounts.account_type: SIM is SIM, every other type WORK (SIM-D3)', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'journal_day', unit: UNIT.day, source: 'signals.broker_day — an account with a login files its days by the broker\'s clock (D-541); --from/--to filter on it', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'symbol', unit: UNIT.text, source: 'signals.symbol', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'side', unit: 'LONG or SHORT', source: 'signals.side', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'signal_time', unit: 'YYYY-MM-DDTHH:MM, broker clock', source: 'signals.signal_time — the signal bar\'s opening minute', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'e1', unit: UNIT.price, source: `signals.e1_scaled ${PRICE}`, origin: 'frozen', nullMeans: 'never empty' },
  { name: 'sl', unit: UNIT.price, source: `signals.sl_scaled ${PRICE}`, origin: 'frozen', nullMeans: 'never empty' },
  { name: 'tp', unit: UNIT.price, source: `signals.tp_scaled ${PRICE}`, origin: 'frozen', nullMeans: 'never empty' },
  { name: 'atr', unit: UNIT.price, source: `signals.atr_scaled ${PRICE} — ATR(14, M1), true range`, origin: 'frozen', nullMeans: 'never empty' },
  { name: 'context_in_force', unit: 'UP, DOWN, RANGE or NONE', source: 'signals.context_in_force — his call in force when it completed', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'news_blocked', unit: '1 or 0', source: 'signals.news_blocked — a high-impact release within ±15 min', origin: 'frozen', nullMeans: 'the calendar could not be read — never "no news"' },
  { name: 'status', unit: 'SHADOW, ALERTED, MISSED or TAKEN', source: 'signals.status', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'detected_at', unit: UNIT.instant, source: 'signals.detected_at', origin: 'frozen', nullMeans: 'never empty' },
  { name: 'ai_label', unit: 'HIGH or LOW', source: 'ai_quality_labels.label — Claude\'s blind label, written once from the signal\'s own row (SIG-A engine, D-860)', origin: 'frozen', nullMeans: 'not labelled: no call that day, or the signal left out of it' },
  { name: 'ai_label_why', unit: UNIT.text, source: 'ai_quality_labels.why — its one sentence', origin: 'frozen', nullMeans: 'not labelled' },
  ACTOR, // who played the row (SIM-4) — last, as every new column is (C6)
]
