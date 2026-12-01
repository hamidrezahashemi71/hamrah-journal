import { createContext, useRef, useState, type DragEvent, type ReactNode } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { carriesFiles, clipboardReader, imageFilesFrom, imageFilesFromList, readClipboardImages, type ImageNotice } from './clipboard.ts'
import { CropFrame } from './CropFrame.tsx'
import { IMAGES_WORDS } from './locale/index.ts'
import styles from './ImageDropZone.module.css'
import { useWaitForImage } from './useWaitForImage.ts'
import { WaitForImageButton } from './WaitForImage.tsx'
import { useWindowShot, WindowShotButton } from './WindowShot.tsx'

/** A key's name, as printed on the keyboard — the same in both languages, so not a locale word. */
const CTRL_KEY = 'Ctrl'

/**
 * What the zone offers the strip inside it: a way to put focus on **Add image**.
 *
 * The strip needs it when its last screenshot is removed — there is no neighbour left to land on, and
 * the strip itself unmounts (B3, 12a). A context rather than a prop, because the strip is this zone's
 * `children` and is rendered by `CardFormFrame`, which would otherwise carry a callback it has no use for.
 */
export const ImageZoneContext = createContext<{ focusPicker: () => void } | null>(null)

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
  /** Something arrived that was not an image, or the clipboard could not be read. The frame owns the message; paste reaches it too. */
  onReject: (notice: ImageNotice) => void
  /** The refusal to show, or null. Rendered here because this is where the images are. */
  notice?: ImageNotice | null
  /** The image strip, so the drop target and what it holds are one region. */
  children: ReactNode
}

export function ImageDropZone({ onFiles, onReject, notice, children }: ImageDropZoneProps) {
  const words = useWords(IMAGES_WORDS)
  const picker = useRef<HTMLInputElement>(null)
  const addImage = useRef<HTMLButtonElement>(null)
  const [over, setOver] = useState(false)
  // One object for the life of the zone, so the strip does not re-render because this one did.
  const [zone] = useState(() => ({ focusPicker: () => { addImage.current?.focus() } }))
  // Read once: whether this page may read the clipboard does not change while the form is open (D-577).
  const [clipboard] = useState(() => clipboardReader(window))
  // «منتظر عکس» (SHOT-1 part B, D-1082): armed by its press, it takes the next new picture when the journal has the focus again.
  const wait = useWaitForImage(clipboard, onFiles, onReject)
  // «از پنجره» (SHOT-1 part A, D-1083): one frame of a window he picks, cropped below the head; its press disarms the wait.
  const shot = useWindowShot(onFiles, onReject, wait.disarm)

  /** «چسباندن تصویر»: what is on the clipboard, down the picker's own path — or the refusal, said in the zone. */
  async function pasteFromClipboard(reader: Pick<Clipboard, 'read'>): Promise<void> {
    const read = await readClipboardImages(reader)
    if (read.state === 'files') onFiles([...read.files])
    else onReject(read.state === 'denied' ? 'clipboardDenied' : 'notAnImage')
  }

  /**
   * **`preventDefault` first, unconditionally — before any test of what was dropped.**
   *
   * `onDragOver` below already claims *every* file drag, so the drop always lands here. The first
   * version of this returned early when nothing was an image, *before* cancelling the event — and
   * the browser's default action for a dropped file is to navigate to it. So dropping a PDF, a
   * folder, or a file whose type the OS reports as empty replaced the page: the half-written card,
   * its text, and every screenshot already pasted into it, gone in one mis-aimed drag.
   *
   * It was invisible to every test (nothing drives a real drag) and it is exactly the data loss
   * UX rule 4 exists to forbid. Found by the `web-design-guidelines` pass on day 9.
   */
  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault()
    setOver(false)

    const files = imageFilesFrom(event.dataTransfer.items)
    if (files.length === 0) {
      onReject('notAnImage')
      return
    }

    onFiles(files)
  }

  return (
    <div
      className={over ? `${styles.zone} ${styles.over}` : styles.zone}
      data-form-part="images"
      onDrop={handleDrop}
      onDragOver={(event) => {
        // Without this the browser navigates away to the dropped file — the default that makes
        // drop targets look broken.
        if (carriesFiles(event.dataTransfer)) event.preventDefault()
      }}
      // Only for what could be dropped here: a thumbnail of the strip on its way to another place is not (UX-12 item 6).
      onDragEnter={(event) => { if (carriesFiles(event.dataTransfer)) setOver(true) }}
      onDragLeave={(event) => {
        // Only when the pointer has actually left the zone, not when it crosses a thumbnail
        // inside it — otherwise the highlight flickers all the way across the strip.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
      }}
    >
      <div className={styles.head}>
        {/* The chord is one left-to-right run, so `Ctrl+V` does not read `V+Ctrl` inside a Farsi sentence. */}
        <p className={styles.hint}>
          {words.drop.hint(
            <bdi dir="ltr">
              <kbd>{CTRL_KEY}</kbd>+<kbd>V</kbd>
            </bdi>,
          )}
        </p>
        <span className={styles.actions}>
          {clipboard !== null && (
            <Button variant="secondary" size="sm" data-paste-image onClick={() => { void pasteFromClipboard(clipboard) }}>
              {words.drop.paste}
            </Button>
          )}
          {clipboard !== null && <WaitForImageButton wait={wait} />}
          <WindowShotButton shot={shot} />
          <Button
            ref={addImage}
            variant="secondary"
            size="sm"
            onClick={() => {
              picker.current?.click()
            }}
          >
            {words.drop.add}
          </Button>
        </span>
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
            // Filtered by the same rule as paste and drop. `accept` above is only a hint — the
            // file dialog lets anyone switch it to "All files" — so without this a chosen PDF was
            // staged as though it were a screenshot, drew a broken preview, and was refused only
            // when Save was pressed. Paste and drop had always filtered; the picker had not.
            const files = imageFilesFromList(event.target.files)
            // Cleared so choosing the same file twice in a row fires `change` the second time.
            event.target.value = ''

            if (files.length === 0) {
              onReject('notAnImage')
              return
            }
            onFiles(files)
          }}
        />
      </div>

      {/* Where the refusal lands, for all three routes in — this is where the images are, so it is
          where their absence has to be explained. `role="alert"` because it answers an action the
          user just took and there is nothing else on screen to show it failed. */}
      {shot.frame !== null && <CropFrame frame={shot.frame} onKeep={shot.keep} onDrop={shot.drop} />}
      {wait.armed && <p className={styles.waiting} role="status">{words.drop.waiting}</p>}
      {notice !== null && notice !== undefined && (
        <p className={styles.notice} role="alert">
          {words.notice[notice]}
        </p>
      )}

      <ImageZoneContext value={zone}>{children}</ImageZoneContext>
    </div>
  )
}
