/**
 * **The harness's pin** (as GREEN-2's `MOOD_ASK_PIN_KEY`, D-669): set to `never`, yesterday's plans do not open their
 * dialog by themselves — the chip still shows. Specs written before PLAN-SWEEP leave plans open on yesterday and open
 * today; a dialog that took the focus would answer their keys and clicks. No screen of the app writes it;
 * `plan-executor.spec.ts` runs without it. A plain module, so the e2e harness can read the key without a stylesheet.
 */
export const SWEEP_ASK_PIN_KEY = 'hamrah.sweepAsk'

export function sweepAskPinnedOff(storage: () => Pick<Storage, 'getItem'>): boolean {
  try {
    return storage().getItem(SWEEP_ASK_PIN_KEY) === 'never'
  } catch {
    return false
  }
}
