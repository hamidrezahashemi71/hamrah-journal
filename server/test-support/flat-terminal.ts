import type { TerminalOrder, TerminalPosition, TerminalReading } from '../../shared/schemas/terminal.ts'
import type { TerminalSource } from '../terminal/connector.ts'

/**
 * **MetaTrader as a send reads it, in a test** (RISK-FRAME-1 session 2, D-1209) — the one source every executor test's deps
 * name (scope-warden's cut 5: the route requires a terminal, and there is no fallback in production). It counts its reads, so a
 * test can say a press read it, and a replace read it twice. The answer may change between reads (`terminalReading`).
 */
export type CountingTerminal = Pick<TerminalSource, 'read'> & { readonly reads: () => number }

/** What the terminal holds: none, unless the test names its orders and positions. */
export interface Held {
  readonly orders?: readonly TerminalOrder[]
  readonly positions?: readonly TerminalPosition[]
  readonly connected?: boolean
}

/** A snapshot of `login`'s terminal, connected, holding what the test names and nothing else. */
export function snapshotOf(login: number, { orders = [], positions = [], connected = true }: Held = {}): TerminalReading {
  return {
    state: 'present',
    snapshot: {
      terminal: { name: 'MetaTrader 5', build: 5000, connected },
      account: { number: login, company: 'Test', server: 'Test-Demo', currency: 'USD', trade_mode: 'DEMO', balance_minor: 1_000_000 },
      orders: [...orders],
      positions: [...positions],
    },
  }
}

/** A source answering `answer()` at each read — so a test may change what MetaTrader holds between a replace's two reads. */
export function terminalReading(answer: () => TerminalReading): CountingTerminal {
  let reads = 0
  return {
    read: () => {
      reads += 1
      return Promise.resolve(answer())
    },
    reads: () => reads,
  }
}

/** `login`'s terminal, connected, nothing waiting and no position: the send's read that changes nothing a gate says. */
export const flatTerminal = (login: number, held: Held = {}): CountingTerminal => terminalReading(() => snapshotOf(login, held))

/** No connector answered: what every gate that counts the waiting list must read as ✖. */
export const ABSENT_TERMINAL_READING: TerminalReading = { state: 'absent', reason: 'connector' }
