import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'

/**
 * A terminal snapshot written by hand (day 16) — one pending order on gold, one open position on a five-digit pair.
 * The integers are the connector's own test values (`connector/tests/test_normalize.py`), so the two sides are
 * checked against the same numbers: 4394.12 is 439412 at scale 100, 1.16752 is 116752 at scale 100000.
 */
export const SNAPSHOT: TerminalSnapshot = {
  terminal: { name: 'MetaTrader 5', build: 6182, connected: true },
  account: { number: 12345678, company: 'Alpari', server: 'Alpari-MT5-Demo', currency: 'USD', trade_mode: 'DEMO', balance_minor: 1_000_000 },
  orders: [
    {
      ticket: 'ORDER:375371967', symbol: 'XAUUSD', direction: 'LONG', pending_type: 'BUY_LIMIT',
      volume_lots_hundredths: 20, price_scale: 100, entry_scaled: 439412, trigger_scaled: null,
      stop_scaled: 438412, target_scaled: 441412,
    },
  ],
  positions: [
    {
      ticket: 'POSITION:375371968', symbol: 'EURUSD', direction: 'SHORT', volume_lots_hundredths: 4,
      price_scale: 100000, entry_scaled: 116752, stop_scaled: null, target_scaled: 116252,
    },
  ],
}

