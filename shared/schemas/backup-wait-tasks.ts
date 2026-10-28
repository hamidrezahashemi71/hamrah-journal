import { z } from 'zod'

import { SESSION_NOTE_BACKUP_SHAPE, sessionNoteIssues } from './backup-session-notes.ts'
import type { SessionNoteRow } from './session-notes.ts'
import { WaitTaskSchema, type WaitTask } from './wait-task.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **His waiting list, in a backup** (0047, WAIT-1, D-785) — spread into `BackupShapeSchema`. Optional, as every list
 * since 0015. Mostly the journal's, not an account's: a file that holds the key replaces his list whole; a file from
 * before 0047 leaves it standing, as a file from before 0039 leaves his session notes (D-584, D-637).
 */
export const WAIT_TASK_BACKUP_SHAPE = {
  wait_tasks: z.array(WaitTaskSchema).optional(),
}

/**
 * **0047's list, judged before a restore touches anything**: each task once, an account it names in the file, at most
 * one under way (`uq_wait_task_doing`), and every reminder of a task pointing at a task the file holds.
 */
export function waitTaskIssues(
  tasks: readonly WaitTask[],
  reminders: readonly { readonly id: string; readonly wait_task_id: string | null; readonly status: string }[],
  accountIds: ReadonlySet<string>,
): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  let doing = 0
  tasks.forEach((task, index) => {
    if (seen.has(task.id)) issues.push({ path: ['wait_tasks', index, 'id'], message: `waiting-list task ${task.id} is in this backup twice — this backup is damaged` })
    seen.add(task.id)
    if (task.account_id !== null && !accountIds.has(task.account_id)) {
      issues.push({ path: ['wait_tasks', index, 'account_id'], message: `waiting-list task ${task.id} belongs to account ${task.account_id}, which is not in this backup` })
    }
    if (task.status === 'DOING') doing += 1
  })
  if (doing > 1) issues.push({ path: ['wait_tasks'], message: 'two waiting-list tasks are under way at once — this backup is damaged' })
  const open = new Set<string>()
  reminders.forEach((reminder, index) => {
    if (reminder.wait_task_id === null) return
    if (!seen.has(reminder.wait_task_id)) {
      issues.push({ path: ['reminders', index, 'wait_task_id'], message: `reminder ${reminder.id} belongs to waiting-list task ${reminder.wait_task_id}, which is not in this backup` })
    }
    if (reminder.status === 'done') return
    if (open.has(reminder.wait_task_id)) issues.push({ path: ['reminders', index, 'wait_task_id'], message: `an open reminder of waiting-list task ${reminder.wait_task_id} is in this backup twice` })
    open.add(reminder.wait_task_id)
  })
  return issues
}

/**
 * **The journal's own lists, not an account's** — his session notes (0039) and his waiting list (0047) — as one shape
 * and one judging, so `backup.ts` names them once.
 */
export const JOURNAL_LIST_BACKUP_SHAPE = { ...SESSION_NOTE_BACKUP_SHAPE, ...WAIT_TASK_BACKUP_SHAPE }

export function journalListIssues(
  backup: {
    readonly session_notes?: readonly SessionNoteRow[] | undefined
    readonly wait_tasks?: readonly WaitTask[] | undefined
    readonly reminders?: readonly { readonly id: string; readonly wait_task_id: string | null; readonly status: string }[] | undefined
  },
  accountIds: ReadonlySet<string>,
): Issue[] {
  return [...sessionNoteIssues(backup.session_notes ?? []), ...waitTaskIssues(backup.wait_tasks ?? [], backup.reminders ?? [], accountIds)]
}
