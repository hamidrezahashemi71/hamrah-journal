import { describe, expect, it, vi } from 'vitest'

import type { ReminderView } from '../../../shared/schemas/reminder.ts'
import { askOnce, pageNotifications, showRings, shownStore, type NotificationApi } from './notifier.ts'

/**
 * **The browser channel** (FIELD-1C): a notification only when he allowed it, permission asked only while the browser
 * has not been asked, and a ring shown once — remembered in storage, or in memory when storage refuses.
 */
const ring = (fired_at: string): ReminderView => ({
  account_id: '00000000-0000-4000-8000-0000000000aa', day: '2026-10-18', first_line: 'NFP at 16:30',
  reminder: {
    id: '00000000-0000-4000-8000-000000000001', card_id: '00000000-0000-4000-8000-000000000002', wait_task_id: null, due_at: fired_at, repeat: 'none',
    channel_browser: true, channel_telegram: false, status: 'fired', snoozed_until: null, fired_at, late: false,
    telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: fired_at, updated_at: fired_at,
  },
})
const api = (permission: NotificationApi['permission'], answer: NotificationApi['permission'] = 'granted') => ({
  permission,
  requestPermission: vi.fn(() => Promise.resolve(answer)),
  show: vi.fn<NotificationApi['show']>(),
})
const memory = (): Storage => {
  const items = new Map<string, string>()
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) } as Storage
}

describe('showRings', () => {
  it('shows a ring only when he allowed notifications — never when denied, unasked or unsupported', () => {
    for (const permission of ['denied', 'default'] as const) {
      const denied = api(permission)
      expect(showRings([ring('2026-10-18T11:00:00Z')], denied, 'Hamrah — reminder', shownStore(memory))).toBe(0)
      expect(denied.show).not.toHaveBeenCalled()
    }
    expect(showRings([ring('2026-10-18T11:00:00Z')], null, 'x', shownStore(memory))).toBe(0)
    const allowed = api('granted')
    expect(showRings([ring('2026-10-18T11:00:00Z')], allowed, 'Hamrah — reminder', shownStore(memory))).toBe(1)
    expect(allowed.show).toHaveBeenCalledWith('Hamrah — reminder', 'NFP at 16:30', '00000000-0000-4000-8000-000000000001@2026-10-18T11:00:00Z')
  })

  it('remembers a ring as shown across a reload, and in memory when storage refuses', () => {
    const storage = memory()
    showRings([ring('2026-10-18T11:00:00Z')], api('granted'), 'x', shownStore(() => storage))
    expect(shownStore(() => storage).has('00000000-0000-4000-8000-000000000001@2026-10-18T11:00:00Z')).toBe(true)
    const refusing = shownStore(() => { throw new Error('blocked') })
    refusing.add('k')
    expect(refusing.has('k')).toBe(true)
  })
})

describe('askOnce', () => {
  it('asks only while the browser has not been asked, and keeps any other answer', async () => {
    const unasked = api('default', 'granted')
    expect(await askOnce(unasked)).toBe('granted')
    expect(unasked.requestPermission).toHaveBeenCalledTimes(1)
    const denied = api('denied')
    expect(await askOnce(denied)).toBe('denied')
    expect(denied.requestPermission).not.toHaveBeenCalled()
    expect(await askOnce(null)).toBe('unsupported')
  })
})

/** SIM-3 item 6 (D-752): the simulator's page has no Notification API at all — in-app only. */
describe('pageNotifications', () => {
  it('is the page’s own on his journal, and none on the simulator’s', () => {
    class FakeNotification {
      static permission = 'granted'
      static requestPermission = (): Promise<string> => Promise.resolve('granted')
    }
    vi.stubGlobal('window', { Notification: FakeNotification })
    try {
      expect(pageNotifications(false)).not.toBeNull()
      expect(pageNotifications(true)).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})