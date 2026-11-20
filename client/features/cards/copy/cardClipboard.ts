import { createContext, useContext, useMemo, useState } from 'react'

/**
 * **The card waiting to be pasted** (UX-4, D-471) — an in-app clipboard, and never the operating system's: `Ctrl+V`
 * stays the screenshot paste (UX rule 1), and a card's images could not ride the system clipboard anyway.
 *
 * It holds a **reference**, not the card: the server copies the card as it is at the moment of the paste, with every
 * image, and answers 404 if it has gone since. One value, provided once in `App` — above the pages, so it survives a
 * change of day, month, account or page. It is plain state: a reload empties it (`scope-warden`'s cut, D-472), and he
 * copies again.
 *
 * It stays loaded after a paste, so one analysis can go into each of his accounts.
 */
export interface CopiedCard {
  cardId: string
  /** The card's first line — or its kind's name when it has no text — for the paste control's tooltip. */
  firstLine: string
}

export interface CardClipboard {
  copied: CopiedCard | null
  copy: (card: CopiedCard) => void
  clear: () => void
}

export const CardClipboardContext = createContext<CardClipboard | null>(null)

/** The clipboard's state, held where it is provided. */
export function useCardClipboardState(): CardClipboard {
  const [copied, setCopied] = useState<CopiedCard | null>(null)
  return useMemo(() => ({ copied, copy: setCopied, clear: () => { setCopied(null) } }), [copied])
}

/** No provider is an error, never an empty clipboard — a copy that silently went nowhere would look like it worked. */
export function useCardClipboard(): CardClipboard {
  const clipboard = useContext(CardClipboardContext)
  if (clipboard === null) throw new Error('useCardClipboard was called outside CardClipboardContext — App provides it once')
  return clipboard
}
