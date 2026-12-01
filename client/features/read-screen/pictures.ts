/**
 * **A picture on the read screen, its decisions pure** (UX-12 item 4, D-1112) — no jsdom layer exists (D-034), so what a
 * press and a key do is held here, and `ReadShot` / `ReadPage` only draw it.
 */

/** `default`: the picture's own pixels at most, inside the text's column. `small`: a press smaller still. Not stored. */
export type ShotSize = 'default' | 'small'

/** What a press leaves: the other size — or the size as it is, on a picture with no smaller one. */
export function nextSize(size: ShotSize, offered: boolean): ShotSize {
  if (!offered) return size
  return size === 'default' ? 'small' : 'default'
}

/** A smaller size is offered only to a picture drawn wider than it: a phone's, or any on a narrow window, has none. */
export const offersSmaller = (drawnWidth: number, smallWidth: number): boolean => smallWidth > 0 && drawnWidth > smallWidth

/**
 * **The picture an arrow reaches while one fills the page** — the one toward the page's end edge is the next, as the
 * screenshot viewer's and the walk's; it stops at both ends. Null for any other key: that one is not the pictures'.
 */
export function pictureStep(at: number, count: number, key: string, direction: 'ltr' | 'rtl'): number | null {
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null
  const step = (key === 'ArrowRight') === (direction === 'ltr') ? 1 : -1
  return Math.min(Math.max(at + step, 0), count - 1)
}
