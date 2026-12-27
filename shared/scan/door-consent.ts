/**
 * **The versions of «پلن از چت»'s two lines** (SCAN-2, D-1263; the modules spec §3 rule 7) — one for each door, apart from the
 * market snapshot's own (`consent.ts`). He consents to the line he is shown, so a line's text and its number move together: a
 * changed line is a new version, and a door switched on under an older one reads as off until he presses again.
 * `client/features/scan/doors/door-lines.test.ts` pins each line's English and Farsi under its version.
 */
export const PASTE_CONSENT_VERSION = 1
export const FILE_CONSENT_VERSION = 1
