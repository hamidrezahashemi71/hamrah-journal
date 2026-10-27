import { describe, expect, it } from 'vitest'

import { alertOutputsFor, TOAST_OFF } from './alert-outputs.ts'
import { TELEGRAM_OFF } from './telegram-off.ts'

/** SIM-3 item 6 (D-752): a replayed day's alert never leaves its page — no Windows toast, no Telegram. */
describe('where a journal’s alerts go beyond its page', () => {
  it('the simulator’s: nowhere', () => {
    const outputs = alertOutputsFor('SIM')
    expect(outputs.toast).toBe(TOAST_OFF)
    expect(outputs.telegramStore).toBe(TELEGRAM_OFF)
  })

  it('his journal’s: a real toast and his own Telegram store', () => {
    const outputs = alertOutputsFor('WORK')
    expect(outputs.toast).not.toBe(TOAST_OFF)
    expect(outputs.telegramStore).toBeUndefined()
  })
})
