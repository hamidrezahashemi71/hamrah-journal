import { useState } from 'react'

import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { BelowBar, Button } from '../../../design/index.ts'
import { pasteCard } from './api.ts'
import { useCardClipboard } from './cardClipboard.ts'
import { COPY_WORDS } from './locale/index.ts'
import styles from './Copy.module.css'

/**
 * **Paste the copied card onto this day** (UX-4) — in the day's bar, and only while a card is waiting.
 *
 * One press makes the new card: there is no form to confirm, because nothing is being decided — the card says what
 * its source said, and it is his to edit or delete afterwards like any other. Disabled while the request is in
 * flight, so a press held too long cannot paste twice (D-135's defect). There is deliberately **no key** for it: a
 * bare key that silently wrote a card with its images would be the wrong thing to hit by accident.
 *
 * A source that has gone since it was copied says so and empties the clipboard, so the control does not stay there
 * offering something it cannot do. Any other failure keeps it, and says what the server said.
 */
interface PasteCardButtonProps {
  accountId: string
  day: string
  /** The page's re-read after any write. */
  onPasted: () => void
}

export function PasteCardButton({ accountId, day, onPasted }: PasteCardButtonProps) {
  const words = useWords(COPY_WORDS)
  const errorText = useErrorText()
  const clipboard = useCardClipboard()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { copied } = clipboard

  async function paste(cardId: string): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      const result = await pasteCard(cardId, accountId, day)
      if ('gone' in result) {
        clipboard.clear()
        setError(words.gone)
      } else {
        onPasted()
      }
    } catch (cause: unknown) {
      setError(errorText(cause, words.error))
    }
    setBusy(false)
  }

  return (
    <>
      {copied !== null && (
        <Button variant="ghost" size="sm" data-paste-card disabled={busy} title={words.pasteTitle(copied.firstLine)} onClick={() => void paste(copied.cardId)}>
          <PasteIcon />
          <span className={styles.label}>{busy ? words.pasting : words.paste}</span>
        </Button>
      )}
      {/* Below the bar, so the bar stays one line (D-369). It outlives the control: "gone" is said after it has left. */}
      {error !== null && (
        <BelowBar>
          <p className={styles.error} role="alert" data-paste-error>
            {error}
          </p>
        </BelowBar>
      )}
    </>
  )
}

/** A clipboard with a sheet on it. Decorative: the button's words say what it does. */
function PasteIcon() {
  return (
    <svg className={styles.icon} aria-hidden="true" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="3" width="9" height="11" rx="1.5" />
      <path d="M6 3V2.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V3M6 8h4M6 10.5h4" />
    </svg>
  )
}
