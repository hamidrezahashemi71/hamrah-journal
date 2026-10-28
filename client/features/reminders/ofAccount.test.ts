import { describe, expect, it } from 'vitest'

import type { ReminderView } from '../../../shared/schemas/reminder.ts'
import { remindersOfAccount } from './ofAccount.ts'

/**
 * **The sidebar lists the open account's reminders only** (§70 Q3, his ruling, 2026-10-18): every account's stay in the
 * one list a note's bell reads, and the sidebar shows those of the account on screen — none while no account is open.
 */
const view = (id: string, account: string | null): ReminderView =>
  ({ reminder: { id }, account_id: account, day: '2026-10-18', first_line: id }) as unknown as ReminderView

describe('remindersOfAccount', () => {
  const list = [view('a1', 'A'), view('b1', 'B'), view('a2', 'A')]

  it('keeps the open account’s, in the list’s own order', () => {
    expect(remindersOfAccount(list, 'A').map((item) => item.reminder.id)).toEqual(['a1', 'a2'])
    expect(remindersOfAccount(list, 'B').map((item) => item.reminder.id)).toEqual(['b1'])
  })

  it('is empty with no account open, or one that holds none', () => {
    expect(remindersOfAccount(list, null)).toEqual([])
    expect(remindersOfAccount(list, 'C')).toEqual([])
  })

  it('keeps a waiting-list task’s on every account open — it belongs to none (WAIT-1, D-787)', () => {
    const withTask = [view('a1', 'A'), view('w1', null), view('b1', 'B')]
    expect(remindersOfAccount(withTask, 'A').map((item) => item.reminder.id)).toEqual(['a1', 'w1'])
    expect(remindersOfAccount(withTask, 'C').map((item) => item.reminder.id)).toEqual(['w1'])
    expect(remindersOfAccount(withTask, null)).toEqual([])
  })
})
