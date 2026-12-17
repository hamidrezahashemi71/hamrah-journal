import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'
import { anyDayCap, symbolDays } from './symbol-day.ts'

/**
 * **R33 «سقف ضرر روزانهٔ نماد» — the day is over for a symbol** (RISK-FRAME-1, D-1207; the plan's §1.3, §2.4): the
 * realized loss on it has reached the day cap he typed for it (Settings → «حساب» → «ریسک هر نماد»).
 *
 * - Integer: `loss ≥ cap`, the cap rounded as R1's limit is. Realized only — never a floating loss (`symbol-day.ts`).
 * - Level 2: the toast, the phone and Telegram by his levels. A hand-placed order gets this alert; the executor's send is
 *   refused by S4's symbol clause (RISK-FRAME-1 session 2). An order already live on the symbol stays (decided, §1.3).
 * - Once per symbol per broker day: its subject is the symbol, its step 0.
 * - Off while no symbol has a cap; `unavailable` when today's deals were not read — said, never skipped.
 *
 * "R33" and not "R32": R32 already names SURVIVE-1's survival cap, and ALERT-TIME-1's plan takes it for its log rule.
 */
export const r33SymbolDay: GuardRule = {
  id: 'R33',
  judge({ facts, figures, fired }) {
    if (!anyDayCap(facts.instruments)) return []
    const days = symbolDays(facts, figures)
    if (days === null || figures === null) return 'unavailable'
    return days
      .filter((day) => day.cap_minor > 0 && day.loss_minor >= day.cap_minor && !hasFired(fired, 'R33', day.symbol, 0))
      .map((day) => ({
        rule: 'R33' as const, level: 2 as const, subject: day.symbol, step: 0,
        measured: {
          symbol: day.symbol,
          loss_minor: day.loss_minor,
          cap_minor: day.cap_minor,
          cap_bp: day.cap_bp,
          balance_at_day_start_minor: figures.balance_at_day_start_minor,
        },
      }))
  },
}
