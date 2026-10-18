/**
 * **The response header a card write answers with its revision's id in** (FIELD-1E, D-604) — a card save, an image
 * attached or removed. A header rather than a field, so the card and the image a client holds stay exactly their row.
 * Absent when the write changed nothing.
 */
export const REVISION_HEADER = 'Hamrah-Revision'

/** The revision a response names, or null — absent, or anything that does not read as an id. */
export function revisionOf(headers: Headers): number | null {
  const value = headers.get(REVISION_HEADER)
  return value !== null && /^[1-9][0-9]{0,15}$/.test(value) ? Number(value) : null
}
