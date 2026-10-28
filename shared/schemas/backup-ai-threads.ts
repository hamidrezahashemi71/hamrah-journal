import { z } from 'zod'

import { AiMessageSchema, AiThreadSchema, type AiMessage, type AiThread } from './ai-thread.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **«گفت‌وگو»'s days, in a backup** (0048, AI-1A, D-795) — spread into `BackupShapeSchema`. Optional, as every list since
 * 0015: a file from before 0048 holds none, and the journal is replaced as that file was — the threads went with their
 * accounts. The API key is in none of them: it is a secret file, never a row (D-795).
 */
export const AI_THREAD_BACKUP_SHAPE = {
  ai_threads: z.array(AiThreadSchema).optional(),
  ai_messages: z.array(AiMessageSchema).optional(),
}

/**
 * **0048's two lists, judged before a restore touches anything**: each id once; one thread per (account, broker day)
 * on an account the file holds; each message once per (thread, seq) in a thread the file holds; a saved answer naming
 * a card the file holds, of the thread's own account.
 */
export function aiThreadIssues(
  backup: { readonly ai_threads?: readonly AiThread[] | undefined; readonly ai_messages?: readonly AiMessage[] | undefined },
  accountIds: ReadonlySet<string>,
  cardAccounts: ReadonlyMap<string, string>,
): Issue[] {
  const issues: Issue[] = []
  const threads = new Map<string, string>()
  const days = new Set<string>()
  ;(backup.ai_threads ?? []).forEach((thread, index) => {
    if (threads.has(thread.id)) issues.push({ path: ['ai_threads', index, 'id'], message: `conversation ${thread.id} is in this backup twice — this backup is damaged` })
    threads.set(thread.id, thread.account_id)
    const day = `${thread.account_id}/${thread.broker_day}`
    if (days.has(day)) issues.push({ path: ['ai_threads', index, 'broker_day'], message: `${thread.broker_day} has two conversations for one account — this backup is damaged` })
    days.add(day)
    if (!accountIds.has(thread.account_id)) {
      issues.push({ path: ['ai_threads', index, 'account_id'], message: `the conversation of ${thread.broker_day} belongs to account ${thread.account_id}, which is not in this backup` })
    }
  })
  const messages = new Set<string>()
  const seqs = new Set<string>()
  ;(backup.ai_messages ?? []).forEach((message, index) => {
    if (messages.has(message.id)) issues.push({ path: ['ai_messages', index, 'id'], message: `conversation message ${message.id} is in this backup twice — this backup is damaged` })
    messages.add(message.id)
    const seq = `${message.thread_id}/${String(message.seq)}`
    if (seqs.has(seq)) issues.push({ path: ['ai_messages', index, 'seq'], message: `conversation ${message.thread_id} holds message ${String(message.seq)} twice — this backup is damaged` })
    seqs.add(seq)
    if (!threads.has(message.thread_id)) {
      issues.push({ path: ['ai_messages', index, 'thread_id'], message: `message ${message.id} belongs to conversation ${message.thread_id}, which is not in this backup` })
    }
    if (message.saved_card_id === null) return
    const owner = cardAccounts.get(message.saved_card_id)
    if (owner === undefined) {
      issues.push({ path: ['ai_messages', index, 'saved_card_id'], message: `message ${message.id} was saved as card ${message.saved_card_id}, which is not in this backup` })
    } else if (threads.has(message.thread_id) && owner !== threads.get(message.thread_id)) {
      issues.push({ path: ['ai_messages', index, 'saved_card_id'], message: `message ${message.id} was saved as card ${message.saved_card_id} of another account — this backup is damaged` })
    }
  })
  return issues
}
