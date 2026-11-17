import { WARNED_ENTRY, type EntryType } from '../../../shared/schemas/entry-type.ts'

/**
 * **His «تاچ اول» warning, in the plan form** (GREEN-3 A; moved with UX-10A item 4, D-1015 — his ruling: the sizing panel
 * left the day status, and this one row of it went to where an entry type is picked). Pure, and a warning only: the plan
 * still saves. A FIRST_TOUCH entry is warned in his own words, from Settings → day rules; any other entry, none chosen,
 * or his words not read yet: no row.
 */
export interface FirstTouchRow {
  readonly key: 'FIRST_TOUCH'
  readonly text: string
}

export function firstTouchRow(entryType: EntryType | null, warning: string | null, words: { readonly firstTouch: (text: string) => string }): FirstTouchRow | null {
  return entryType === WARNED_ENTRY && warning !== null ? { key: 'FIRST_TOUCH', text: words.firstTouch(warning) } : null
}
