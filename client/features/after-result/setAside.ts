import { z } from 'zod'

/**
 * **What he closed unanswered, in this browser — a convenience, never a record** (HOUG-1, the owner's Q1 and Q2 of
 * 2026-11-19). A result he set aside through the warning is not asked again by itself the same day; it comes back
 * under «پایان روز», and «آمار» counts it from what is stored — the answers, never this list. Per account, one day at
 * a time: a new day forgets yesterday's. A refused or unreadable store reads as nothing set aside — the dialog asks again.
 *
 * A plain module, so the e2e harness reads `AFTER_RESULT_ASK_PIN_KEY` without a stylesheet.
 */
export const SET_ASIDE_KEY = 'hamrah.afterResult.setAside'

const StoredSchema = z.record(z.string(), z.strictObject({ day: z.string(), ids: z.array(z.string()) }))
type Stored = z.infer<typeof StoredSchema>

export function readSetAside(storage: () => Pick<Storage, 'getItem'>, accountId: string, day: string): ReadonlySet<string> {
  const entry = readAll(storage)[accountId]
  return new Set(entry?.day === day ? entry.ids : [])
}

/** Sets these aside for the day — added to what the day already holds, a new day replacing the old. */
export function writeSetAside(storage: () => Pick<Storage, 'getItem' | 'setItem'>, accountId: string, day: string, ids: readonly string[]): void {
  const all = readAll(storage)
  const before = all[accountId]?.day === day ? (all[accountId]?.ids ?? []) : []
  try {
    storage().setItem(SET_ASIDE_KEY, JSON.stringify({ ...all, [accountId]: { day, ids: [...new Set([...before, ...ids])] } }))
  } catch {
    // The browser refused: the dialog asks again on the next read — nothing of his is lost.
  }
}

function readAll(storage: () => Pick<Storage, 'getItem'>): Stored {
  try {
    const raw = storage().getItem(SET_ASIDE_KEY)
    if (raw === null) return {}
    const parsed = StoredSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

/**
 * **The harness's pin** (as PLAN-SWEEP's `SWEEP_ASK_PIN_KEY`): set to `never`, the dialog does not open by itself — the
 * line under a result and the strip row still open it on a press. Specs written before HOUG-1 close positions and keep
 * typing; a dialog that took the focus would answer their keys. No screen of the app writes it; `after-result.spec.ts`
 * runs without it.
 */
export const AFTER_RESULT_ASK_PIN_KEY = 'hamrah.afterResultAsk'

export function askPinnedOff(storage: () => Pick<Storage, 'getItem'>): boolean {
  try {
    return storage().getItem(AFTER_RESULT_ASK_PIN_KEY) === 'never'
  } catch {
    return false
  }
}
