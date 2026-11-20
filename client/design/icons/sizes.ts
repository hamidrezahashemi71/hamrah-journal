/**
 * **The icon sizes offered** (ICON-1, D-1049; UI_DESIGN_SYSTEM §2.3) — in px, written as the `<svg>`'s own width and
 * height: `feed` 12 (the position feed's lines), `glyph` 14 (a button's, a rail's, a mood's), `bar` 16 (the toolbar's
 * and Settings' categories). `css`: no width or height — the caller's class sizes it (the copy, paste and bin buttons,
 * which size their icon by the text around it).
 */
export const ICON_SIZES = { feed: 12, glyph: 14, bar: 16, css: null } as const

export type IconSize = keyof typeof ICON_SIZES
