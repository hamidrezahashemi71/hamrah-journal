/** The attributes of `<html>` the design system reads: the theme (`tokens.css`), the direction and the language. */
const ROOT_ATTRIBUTES = ['data-theme', 'dir', 'lang'] as const

/**
 * **The journal's look, given to the panel's window** (PIN-1, D-1005) — once, at open.
 *
 * A Picture-in-Picture window starts as a blank document of this origin: no stylesheet, no theme, no direction. Every
 * `<link rel="stylesheet">` and `<style>` in the journal's head is cloned into it — the built bundle's sheets, or Vite's
 * injected ones while developing — so the tokens and the panel's own module come along, both themes with them.
 *
 * Copied **once** (scope-warden's cut of an observer): a theme toggled while the panel is open shows at its next open; a
 * language change reloads the page, which closes the window. No `<base href>`: the PiP document's base URL is the
 * journal's own (PIN-1's probe), so the fonts' relative URLs resolve as they do on the page.
 */
export function adoptDocument(from: Document, to: Document): void {
  for (const sheet of from.head.querySelectorAll('link[rel="stylesheet"], style')) to.head.append(sheet.cloneNode(true))
  for (const name of ROOT_ATTRIBUTES) {
    const value = from.documentElement.getAttribute(name)
    if (value !== null) to.documentElement.setAttribute(name, value)
  }
}
