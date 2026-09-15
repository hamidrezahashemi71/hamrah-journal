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
 * What a person is told when what they pasted, dropped or picked was not an image.
 *
 * One sentence, in one place, because all three paths reach it and three wordings for one refusal
 * would read as three different problems. It names the formats rather than only the refusal, so
 * the next action is in the message (UX rule 8).
 *
 * Kept in step with the server's allow-list in `server/media/storage.ts` — which stays the
 * authority. This is the client saying the same thing sooner, not a second rule.
 */
export const NOT_AN_IMAGE_NOTICE =
  'That was not an image, so nothing was added. Screenshots only — PNG, JPEG, WebP or GIF.'

/**
 * A screenshot arrived while the card was saving. The save has already taken its list, so the file is
 * refused out loud rather than shown in a strip it would silently not be saved from (11e review, D-137).
 */
export const STILL_SAVING_NOTICE = 'The card is saving, so that screenshot was not added. Add it again once it has saved.'
