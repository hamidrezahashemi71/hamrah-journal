import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'

/** A message of the day's «گفت‌وگو» as day.md prints it — nothing of its tokens, model or images. */
export type ThreadLine = Pick<AiMessage, 'role' | 'body' | 'gate' | 'outcome' | 'created_at'>

/**
 * **The day's «گفت‌وگو», in day.md** (AI-1C, D-828; the owner's ruling, 2026-10-30): his questions and Claude's
 * answers in order, each verbatim, so the exported file and the evening draft's input are one writer (D-800's rule).
 * An answer that failed is one line — what arrived before the failure is not an answer. A day with no thread says
 * nothing at all: the section is absent, as an empty conversation was never had.
 */
export function threadSection(thread: readonly ThreadLine[], localTime: (at: string) => string): string[] {
  if (thread.length === 0) return []
  return [
    `## «گفت‌وگو» (messages n=${String(thread.length)})`,
    '',
    ...thread.flatMap((message): string[] => {
      const when = `${localTime(message.created_at)}, ${message.gate}`
      if (message.role === 'USER') return [`### ${when} — his question`, '', message.body.trim(), '']
      if (message.outcome !== 'ANSWERED') return [`- ${when} — Claude: no answer (the call failed).`, '']
      return [`### ${when} — Claude`, '', message.body.trim(), '']
    }),
  ]
}
