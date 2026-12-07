import { useEffect, useEffectEvent } from 'react'

import type { Route } from '../../app/routes.ts'
import { navigate } from '../../app/useRoute.ts'
import { isSearchChord } from '../cards/index.ts'

/** The page's field — the one element the chord and the magnifier look for (D7). */
export const FIELD_SELECTOR = '[data-search-field]'

/** Where Ctrl+K and the magnifier go: an empty field, on the account the journal is on (`App.tsx` resolves `null`). */
const SEARCH_START: Route = { name: 'search', accountId: null, q: '' }

/**
 * **Open the search** (D7, D8): off the page, the page with an empty field; on it, the field focused with its words
 * selected — so a second Ctrl+K starts a new search over the last one.
 */
export function openSearch(): void {
  const field = document.querySelector<HTMLInputElement>(FIELD_SELECTOR)
  if (field === null) return void navigate(SEARCH_START)
  field.focus()
  field.select()
}

/**
 * **Ctrl+K, from anywhere** (SEARCH-1 D7, D-1177) — mounted once, in `App.tsx`. The chord is always kept from the
 * browser (it would jump to the address bar), and acts only when no dialog is open: never over a card form (P4). It works
 * while the caret is in a field outside a dialog — it is a chord, not a bare key. Nothing else opens the page by itself.
 */
export function useSearchChord(): void {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isSearchChord(event)) return
    event.preventDefault()
    if (document.querySelector('dialog[open]') !== null) return
    openSearch()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])
}
