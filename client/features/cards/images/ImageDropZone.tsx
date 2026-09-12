import { useRef, useState, type DragEvent, type ReactNode } from 'react'

import { Button } from '../../../design/index.ts'
import { carriesFiles, imageFilesFrom } from './clipboard.ts'
import styles from './ImageDropZone.module.css'

/**
 * Where images live in a card form: the drop target, the picker, and the strip.
 *
 * **Paste is deliberately not handled here.** A paste happens wherever the caret is — the body
 * textarea, nine times out of ten — and events bubble upward, so a listener on this box would
 * never see the one that matters. `CardFormFrame` puts it on the `<form>`, which is an ancestor
 * of both. See `clipboard.ts`.
 */
interface ImageDropZoneProps {
  onFiles: (files: File[]) => void
  /** The image strip, so the drop target and what it holds are one region. */
  children: ReactNode
}

export function ImageDropZone({ onFiles, children }: ImageDropZoneProps) {
  const picker = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    const files = imageFilesFrom(event.dataTransfer.items)
    setOver(false)
    if (files.length === 0) return

    event.preventDefault()
    onFiles(files)
  }

  return (
    <div
      className={over ? `${styles.zone} ${styles.over}` : styles.zone}
      onDrop={handleDrop}
      onDragOver={(event) => {
        // Without this the browser navigates away to the dropped file — the default that makes
        // drop targets look broken.
        if (carriesFiles(event.dataTransfer)) event.preventDefault()
      }}
      onDragEnter={() => { setOver(true) }}
      onDragLeave={(event) => {
        // Only when the pointer has actually left the zone, not when it crosses a thumbnail
        // inside it — otherwise the highlight flickers all the way across the strip.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      }}
    >
      <div className={styles.head}>
        <p className={styles.hint}>
          Paste a screenshot with <kbd>Ctrl</kbd>+<kbd>V</kbd>, or drop one here.
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            picker.current?.click()
          }}
        >
          Add image
        </Button>
        {/* The picker itself is never shown: the styled Button is the control, and this is the
            file input it drives. `hidden` rather than display:none via CSS so it stays out of
            the tab order without a second rule to remember. */}
        <input
          ref={picker}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(event) => {
            onFiles([...(event.target.files ?? [])])
            // Cleared so choosing the same file twice in a row fires `change` the second time.
            event.target.value = ''
          }}
        />
      </div>

      {children}
    </div>
  )
}
