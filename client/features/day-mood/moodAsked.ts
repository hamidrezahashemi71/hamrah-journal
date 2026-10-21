import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Whether the mood picker has already opened by itself today** (GREEN-2, item 2a, D-669): the first open of the app
 * on a broker day with no mood yet opens it once — skippable, by closing it — and never again that day. Remembered per
 * account in this browser, as the day it last asked; storage that throws reads as "not asked" and writes as nothing,
 * so at worst he is asked once more.
 */
export const MOOD_ASKED_STORAGE_KEY = 'hamrah.moodAsked'

/**
 * **The test harness's pin** — `never` keeps the picker from opening by itself, as `playwright.config.ts` pins the
 * language and the theme: specs written before GREEN-2 open today's day with no mood, and a menu that took the focus
 * and a corner of the header would answer their keys and clicks. No screen of the app writes it; the spec of this
 * feature runs without it (D-669).
 */
export const MOOD_ASK_PIN_KEY = 'hamrah.moodAsk'

function readAll(storage: () => ReadableStorage): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(storage().getItem(MOOD_ASKED_STORAGE_KEY) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const days: Record<string, string> = {}
    for (const [accountId, day] of Object.entries(parsed)) if (typeof day === 'string') days[accountId] = day
    return days
  } catch {
    return {}
  }
}

export function wasAsked(storage: () => ReadableStorage, accountId: string, day: string): boolean {
  return pinnedOff(storage) || readAll(storage)[accountId] === day
}

function pinnedOff(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(MOOD_ASK_PIN_KEY) === 'never'
  } catch {
    return false
  }
}

/** One account, one day: asking today forgets yesterday. False when the browser refused it. */
export function markAsked(storage: () => ReadableStorage & WritableStorage, accountId: string, day: string): boolean {
  try {
    storage().setItem(MOOD_ASKED_STORAGE_KEY, JSON.stringify({ ...readAll(storage), [accountId]: day }))
    return true
  } catch {
    return false
  }
}
