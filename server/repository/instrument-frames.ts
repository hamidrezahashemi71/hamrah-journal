import { RiskFrameSchema, type RiskFrame } from '../../shared/schemas/risk-frame.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { getInstrument } from './instruments.ts'

/**
 * **Write his risk frame for one of an account's symbols** (RISK-FRAME-1, migration 0094, D-1207) — the only statement that
 * writes the two columns, and they are the only columns it names.
 *
 * Never `updated_at`: that column is the DEFINITION's evidence — `instrument_confirmation_history` copies it as "when it
 * agreed" (`instruments.ts`) — and a frame is his decision about a symbol, not a figure of it (the plan's trap 1). Never a
 * figure either, so D-272's guarantee holds beside it: nothing here can move a number a card is priced by.
 *
 * Both numbers every time, each `null` or a number: the settings block sends the row as it stands. Refused here (Zod) before
 * the table refuses it (0094's CHECKs). `null` when the account does not define the symbol — the route's 404.
 */
export function setRiskFrame(db: Db, accountId: string, symbol: string, frame: RiskFrame): Instrument | null {
  const { risk_per_trade_bp, day_loss_max_bp } = RiskFrameSchema.parse(frame)
  const changed = db
    .prepare('UPDATE instruments SET risk_per_trade_bp = ?, day_loss_max_bp = ? WHERE account_id = ? AND symbol = ?')
    .run(risk_per_trade_bp, day_loss_max_bp, accountId, symbol)
  return changed.changes === 0 ? null : getInstrument(db, accountId, symbol)
}
