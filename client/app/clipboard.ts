export type CopyOutcome = 'copied' | 'failed'

/** The window whose clipboard is written — the journal's own, or the plans panel's (PIN-1). */
export interface ClipboardView {
  readonly navigator: { readonly clipboard?: Pick<Clipboard, 'writeText'> }
}

/**
 * **Text onto the clipboard, and whether it got there** — the one write every copy control makes (`CopyFigure`, the
 * plan's order strip, the plans panel). `writeText` can reject, and `navigator.clipboard` is absent outside a secure
 * context (anything but localhost or HTTPS), so a failure is an answer the caller must say out loud: silence means he
 * pastes whatever the clipboard held before.
 *
 * **`view` is the window the press was made in** (PIN-1, D-1006). A press inside the always-on-top panel leaves the
 * focus there, not in the journal, and Chrome refuses a clipboard write from a document without the focus — so the
 * panel writes through its own window's `navigator`. Every other caller is in the journal and passes nothing.
 */
export async function writeToClipboard(text: string, view: ClipboardView = window): Promise<CopyOutcome> {
  // The DOM types promise a clipboard; a page served over plain HTTP from another machine has none.
  const clipboard = view.navigator.clipboard
  if (clipboard === undefined) return 'failed'
  try {
    await clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
