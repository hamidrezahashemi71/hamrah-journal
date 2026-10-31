import { useState, type ClipboardEvent, type KeyboardEvent } from 'react'

import { AI_IMAGES_MAX } from '../../../shared/schemas/ai-thread.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, TextArea } from '../../design/index.ts'
import { imageFilesFrom } from '../cards/images/clipboard.ts'
import type { PendingImage } from '../cards/images/staged.ts'
import { isSaveChord } from '../cards/keymap.ts'
import { useStagedImages } from '../cards/images/useStagedImages.ts'
import { readAiDraft, writeAiDraft } from './box.ts'
import { imageProblem } from './images.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **The question being written**: his text (`dir="auto"`, kept through a reload — UX rule 4) and the screenshots he
 * pasted with Ctrl+V, staged exactly as a card form stages them. Ctrl+Enter sends. Remounted after each answer, which
 * clears the strip; what was sent stays with its answer for «ذخیره به‌عنوان #analysis».
 */
export function AiComposer({ accountId, day, canSend, onSend }: {
  accountId: string
  day: string
  /** The gate's answer (UX-7 item 5): the box stays his to write in either way; only sending waits — the line above says why. */
  canSend: boolean
  /** Answers whether the question went: a refusal keeps the text and the images where they are. */
  onSend: (text: string, images: readonly PendingImage[]) => Promise<boolean>
}) {
  const words = useWords(AI_CHAT_WORDS)
  const [text, setText] = useState(() => readAiDraft(() => window.localStorage, accountId, day))
  const [notice, setNotice] = useState<string | null>(null)
  const media = useStagedImages([])
  const write = (next: string): void => { setText(next); writeAiDraft(() => window.localStorage, accountId, day, next) }

  const paste = (event: ClipboardEvent): void => {
    const files = imageFilesFrom(event.clipboardData.items)
    if (files.length === 0) return
    event.preventDefault()
    const problem = files.map(imageProblem).find((one) => one !== null) ?? null
    if (problem !== null) return void setNotice(words[problem])
    if (media.staged.length + files.length > AI_IMAGES_MAX) return void setNotice(words.tooMany)
    setNotice(null)
    media.add(files)
  }
  const send = async (): Promise<void> => {
    if (!canSend || text.trim() === '') return
    const staged = await media.settled()
    try {
      const pending = staged.filter((entry): entry is PendingImage => entry.state === 'pending')
      if (await onSend(text.trim(), pending)) write('')
    } finally {
      media.release()
    }
  }
  const onKey = (event: KeyboardEvent): void => {
    if (!isSaveChord(event)) return
    event.preventDefault()
    void send()
  }

  return (
    <div className={styles.composer} data-ai-composer>
      <TextArea rows={3} value={text} placeholder={words.placeholder} data-ai-question
        onChange={(event) => { write(event.target.value) }} onPaste={paste} onKeyDown={onKey} />
      {media.staged.length > 0 && (
        <ul className={styles.thumbs} data-ai-images={media.staged.length}>
          {media.staged.map((entry, index) => (
            <li key={entry.key} className={styles.thumb}>
              {entry.state === 'pending' && <img src={entry.previewUrl} alt="" />}
              <button type="button" className={styles.unthumb} aria-label={words.removeImage} title={words.removeImage} onClick={() => { media.remove(index) }}>×</button>
            </li>
          ))}
        </ul>
      )}
      {notice !== null && <p className={styles.note} role="alert">{notice}</p>}
      <div className={styles.sendRow}>
        <Button size="sm" variant="primary" disabled={!canSend || text.trim() === ''} onClick={() => void send()} data-ai-send>{words.send}</Button>
      </div>
    </div>
  )
}
