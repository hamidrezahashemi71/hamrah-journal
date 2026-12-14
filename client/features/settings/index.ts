/**
 * **Settings' one door** for other features (C11; the import ratchet's `feature-past-index`) — opened by ORDER-END-1 part 2
 * (D-1138) so the day's plan scope reads the account's voices through the voices block's own read (`readVoices`), never a
 * second client of the same route (scope-warden's cut on the plan).
 */
export { readVoices } from './voices/api.ts'
/** The lists he keeps on the page — the plays, the AIs — and their one `reload` (SET-1): «تغییر گروهی پلی» reads both (D-1190). */
export { useSettingsLists } from './lists.ts'
