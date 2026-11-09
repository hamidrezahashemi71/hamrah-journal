import { SP2L_RULES } from '../sp2l/params.ts'

/**
 * **Whether the day's prep card opens the morning check** (PREP-1, the owner's ruling R3, D-943). Pure.
 *
 * From the prep card «پرپ خودکار 09:30» until the first signal candle — 10:30 broker, the detector's own start
 * (`SP2L_RULES.windowFromMinute`, one number, never a copy) — AI-1B's MORNING gate is open, allowed hours or none. Stage 3
 * of his routine (MARKET_PREP §3) follows the machine's stage 1, and the first allowed candle closes it.
 */
export function prepOpensMorning(brokerMinuteOfDay: number, prepCardToday: boolean): boolean {
  return prepCardToday && brokerMinuteOfDay < SP2L_RULES.windowFromMinute
}
