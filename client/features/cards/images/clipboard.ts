import type { ClipboardEvent } from 'react'

/**
 * Getting images out of a clipboard or a drop, and letting everything else past.
 *
 * Its own module because two different elements need it and they are not nested: the **form**
 * listens for paste, because a paste happens wherever the caret is — almost always the body
 * textarea — and events bubble up, so a listener on the image box below would never see it. The
 * image box listens for drop, because a drop happens where the pointer is.
 *
 * That distinction is the whole reason this is not a method on the drop zone. Putting the paste
 * listener on the box looks right and silently breaks the app's headline feature: he types a note,
 * hits `Ctrl+V`, and nothing happens.
 */

/**
 * **The paste listener belongs on the form, not on the image box** — `CardFormFrame`'s, moved here whole with its reasoning
 * (PAUSE-1, D-1124: the frame's length ceiling).
 *
 * A paste arrives at whatever has the caret — the body textarea, almost always, because he
 * types the note and then pastes the chart. Events bubble *up*, so a listener on the image
 * box below the fields would never see it: the headline feature of the whole app would do
 * nothing, in the one flow it exists for. The form is the common ancestor.
 *
 * **And it must not hijack every paste.** `imageFilesFrom` returns nothing for a text
 * clipboard, so a clipboard carrying no file at all is left entirely alone and pasting a
 * paragraph of Farsi into the body still pastes Farsi. `preventDefault` is called only on
 * the branch that actually took an image.
 *
 * A clipboard that *does* carry a file which is not an image is a different case: there is
 * nothing to paste as text either, so it is refused out loud rather than silently. That was
 * the gap — pasting the wrong thing looked exactly like the app being broken.
 */
export function pasteInto(add: (files: readonly File[]) => void, refuse: (notice: ImageNotice) => void): (event: ClipboardEvent<HTMLFormElement>) => void {
  return (event) => {
    const files = imageFilesFrom(event.clipboardData.items)
    if (files.length > 0) {
      event.preventDefault()
      add(files)
      return
    }

    if (event.clipboardData.files.length > 0) {
      event.preventDefault()
      refuse('notAnImage')
    }
  }
}

/**
 * The image files in a transfer, or an empty list.
 *
 * Both filters earn their place. The MIME test is what leaves a text paste alone; `getAsFile()`
 * returning null discards the *string* half of a payload carrying both — copying an image inside
 * a web page puts an `image/png` file and a `text/html` string on the clipboard at once, and the
 * string would otherwise arrive as a picture that cannot be read.
 *
 * (`item.kind === 'file'` would say the same and is the more obvious spelling. It is avoided
 * because in this codebase `kind` means *card kind*, and the lint rule guarding the registry
 * rightly objects to the word being borrowed — the same note `CardFormDialog` carries.)
 */
export function imageFilesFrom(items: DataTransferItemList | undefined): File[] {
  if (items === undefined) return []
  return [...items]
    .filter((item) => item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null)
}

/**
 * Whether a transfer is carrying files at all — what a drop target checks before claiming a drag.
 *
 * `types` is readable during `dragover`, where the items themselves are not: the browser hides
 * the payload until the drop. So this is the coarse test, and `imageFilesFrom` is the exact one
 * that runs when the drop actually happens.
 */
export function carriesFiles(transfer: DataTransfer): boolean {
  return transfer.types.includes('Files')
}

/** The image files a `<input type="file">` produced, filtered by the same rule as paste and drop. */
export function imageFilesFromList(files: FileList | null): File[] {
  return [...(files ?? [])].filter((file) => file.type.startsWith('image/'))
}

/**
 * **«چسباندن تصویر» — the clipboard read on a press** (FIELD-1A item 5, D-577), for where `Ctrl+V` is not at hand: the
 * phone's keyboard, a hand on the mouse. The asynchronous Clipboard API, which a browser offers only in a secure
 * context — `localhost` on his own machine, never the plain `http://` the phone reaches the journal through over the
 * LAN. Null there, and the button is not drawn; the file picker beside it stays.
 *
 * Takes the window as an argument rather than reading the global, so the test can hand it both kinds of page.
 */
export interface ClipboardScope {
  readonly isSecureContext: boolean
  readonly navigator: { readonly clipboard?: { readonly read?: Clipboard['read'] } }
}

export function clipboardReader(scope: ClipboardScope): Pick<Clipboard, 'read'> | null {
  const read = scope.navigator.clipboard?.read
  if (!scope.isSecureContext || read === undefined) return null
  return { read: () => read.call(scope.navigator.clipboard) }
}

/**
 * What one press read: the images on it, as files the picker would have handed over — or that there were none, or
 * that the browser refused (he said no to its question, or said no before). The files then take the picker's own
 * path, so where they are stored, their thumbnail, their order and the export cannot differ (D-577).
 */
export type ClipboardImages =
  | { readonly state: 'files'; readonly files: readonly File[] }
  | { readonly state: 'none' }
  | { readonly state: 'denied' }

export async function readClipboardImages(clipboard: Pick<Clipboard, 'read'>): Promise<ClipboardImages> {
  try {
    const files: File[] = []
    for (const [index, item] of (await clipboard.read()).entries()) {
      const type = item.types.find((one) => one.startsWith('image/'))
      if (type === undefined) continue
      const blob = await item.getType(type)
      files.push(new File([blob], `clipboard-${String(index + 1)}.${type.slice('image/'.length)}`, { type }))
    }
    return files.length === 0 ? { state: 'none' } : { state: 'files', files }
  } catch (cause: unknown) {
    // `NotAllowedError` is the browser's no — his answer, or the page not focused. Anything else read nothing usable.
    return cause instanceof DOMException && cause.name === 'NotAllowedError' ? { state: 'denied' } : { state: 'none' }
  }
}

/**
 * Which refusal the image area shows. The sentences are the images locale's `notice.*` (12b-3); this names the
 * two situations, so the form that notices one never holds a language's text.
 *
 * - **`notAnImage`** — what was pasted, dropped or picked was not an image. One refusal, because all three paths
 *   reach it and three wordings would read as three different problems. It names the formats, so the next action
 *   is in the message (UX rule 8). Kept in step with the server's allow-list in `server/media/storage.ts`, which
 *   stays the authority: this is the client saying the same thing sooner, not a second rule.
 * - **`stillSaving`** — a screenshot arrived while the card was saving. The save has already taken its list, so
 *   the file is refused out loud rather than shown in a strip it would silently not be saved from (D-137).
 * - **`clipboardDenied`** — «چسباندن تصویر» was pressed and the browser would not let the clipboard be read (D-577).
 * - **`noWindow`** / **`captureFailed`** — «از پنجره» (SHOT-1 part A, D-1083): the browser's chooser closed with no window
 *   chosen; or a window was chosen and no picture came from it (no frame in 3 s — a minimised one gives none).
 */
export type ImageNotice = 'notAnImage' | 'stillSaving' | 'clipboardDenied' | 'noWindow' | 'captureFailed'
