/**
 * **The Settings categories** (UX-6B, owner's ruling 2026-10-29; D-819), in the nav's order. Each has an id (the
 * address: `#/settings/<id>`), a drawn icon and the words of its name. What lives in each is `registry.ts`'s.
 */
export const CATEGORY_IDS = ['account', 'connections', 'chat', 'alerts', 'journal', 'backup', 'sim'] as const

export type CategoryId = (typeof CATEGORY_IDS)[number]

export const DEFAULT_CATEGORY: CategoryId = 'account'

export function isCategory(text: string): text is CategoryId {
  return (CATEGORY_IDS as readonly string[]).includes(text)
}
