import { DRAFT_FIELDS, parseEveningDraft } from '../../../shared/ai/evening.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **The evening draft's answer in «گفت‌وگو»** (AI-1C, D-827): its three lines, and where they go — the day review's
 * form, where he edits and saves them; nothing is saved from here. A refused answer (FAILED) is one line, never its
 * text: a figure in it was not in the day's export, and it must not read as a review.
 */
export function EveningAnswer({ message }: { message: AiMessage }) {
  const words = useWords(AI_CHAT_WORDS)
  const draft = message.outcome === 'ANSWERED' ? parseEveningDraft(message.body) : null
  if (draft === null) {
    return <li className={styles.answer} data-ai-answer={message.outcome ?? ''} data-ai-evening><span className={styles.meta}>{words.evening.refusedDraft}</span></li>
  }
  return (
    <li className={styles.answer} data-ai-answer={message.outcome ?? ''} data-ai-evening>
      <dl className={`${styles.draft} ${styles.text}`}>
        {DRAFT_FIELDS.map((field) => (
          <div key={field}>
            <dt className={styles.meta}>{words.evening[field]}</dt>
            <dd dir="auto" data-ai-evening-line={field}>{draft[field] === '' ? '—' : draft[field]}</dd>
          </div>
        ))}
      </dl>
      <span className={styles.meta}>{words.evening.inForm}</span>
    </li>
  )
}
