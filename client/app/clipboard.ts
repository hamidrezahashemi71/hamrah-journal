export type CopyOutcome = 'copied' | 'failed'

/**
 * **Text onto the clipboard, and whether it got there** — the one write every copy control makes (`CopyFigure`, the
 * plan's order strip). `writeText` can reject, and `navigator.clipboard` is absent outside a secure context (anything
 * but localhost or HTTPS), so a failure is an answer the caller must say out loud: silence means he pastes whatever
 * the clipboard held before.
 */
export async function writeToClipboard(text: string): Promise<CopyOutcome> {
  // The DOM types promise a clipboard; a page served over plain HTTP from another machine has none.
  const clipboard = (navigator as Partial<Navigator>).clipboard
  if (clipboard === undefined) return 'failed'
  try {
    await clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
