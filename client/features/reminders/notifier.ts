import type { ReminderView } from '../../../shared/schemas/reminder.ts'
import { isSim } from '../sim/simClock.ts'
import { ringKey } from './browserRings.ts'

/**
 * **The browser's Notification API, at arm's length** (FIELD-1C) — handed in, so the rule "only when he allowed it" is
 * tested with a stand-in, and a browser without the API (or a page in a preview) simply shows nothing.
 *
 * - **Permission is asked once**: on the first save with the browser channel on, while the browser has not been asked.
 *   A browser that said no is never asked again from here — the form says so instead.
 * - **A ring is shown once per browser**: its key is kept in this browser's storage, which may be missing or refuse —
 *   then a ring may show twice on a reload, never not at all.
 */
export type Permission = 'granted' | 'denied' | 'default' | 'unsupported'

export interface NotificationApi {
  readonly permission: Exclude<Permission, 'unsupported'>
  requestPermission(): Promise<Exclude<Permission, 'unsupported'>>
  show(title: string, body: string, tag: string): void
}

/**
 * The page's own, or null where there is none — and **none on the simulator's page, ever** (SIM-3 item 6, D-752): a
 * practice day's reminder is said on its page and never as a notification that could be taken for his own.
 */
export function pageNotifications(sim: boolean = isSim()): NotificationApi | null {
  if (sim || typeof window === 'undefined' || !('Notification' in window)) return null
  const Api = window.Notification
  return {
    get permission() { return Api.permission },
    requestPermission: () => Api.requestPermission(),
    show: (title, body, tag) => { new Api(title, { body, tag }) },
  }
}

export const permissionOf = (api: NotificationApi | null): Permission => api?.permission ?? 'unsupported'

/** Asked only while the browser has not been asked; any other answer stands. */
export async function askOnce(api: NotificationApi | null): Promise<Permission> {
  if (api === null) return 'unsupported'
  if (api.permission !== 'default') return api.permission
  try {
    return await api.requestPermission()
  } catch {
    return api.permission
  }
}

/** Show these rings — only when he allowed it — and remember each as shown. Answers how many were shown. */
export function showRings(rings: readonly ReminderView[], api: NotificationApi | null, title: string, shown: ShownStore): number {
  if (api?.permission !== 'granted') return 0
  let count = 0
  for (const ring of rings) {
    const key = ringKey(ring)
    if (key === null) continue
    api.show(title, ring.first_line, key)
    shown.add(key)
    count += 1
  }
  return count
}

export interface ShownStore {
  has(key: string): boolean
  add(key: string): void
  keys(): ReadonlySet<string>
}

const SHOWN_KEY = 'hamrah.remindersShown'
const KEEP = 100

/** The rings this browser has shown, in its storage — or in memory alone where storage is refused. */
export function shownStore(storage: () => Storage): ShownStore {
  let keys: string[] = []
  try {
    const parsed: unknown = JSON.parse(storage().getItem(SHOWN_KEY) ?? '[]')
    if (Array.isArray(parsed)) keys = parsed.filter((one): one is string => typeof one === 'string')
  } catch {
    keys = []
  }
  return {
    has: (key) => keys.includes(key),
    keys: () => new Set(keys),
    add(key) {
      if (keys.includes(key)) return
      keys = [...keys, key].slice(-KEEP)
      try {
        storage().setItem(SHOWN_KEY, JSON.stringify(keys))
      } catch {
        // Kept in memory for this page; a reload may show it once more.
      }
    },
  }
}
