/**
 * A backup or restore turned away on purpose, with a sentence a person can read.
 *
 * The distinction this type exists to preserve is D-025's: **a deliberate refusal is not a
 * fault.** "That backup is missing four of its screenshots" and "the disk is full" are different
 * events and must not arrive as the same status code. Without a type to tell them apart, the
 * route's only options are to map everything to 400 — which makes a real server fault look like
 * the user's mistake and hides it from anyone reading logs — or to map everything to 500, which
 * makes a damaged backup look like the app is broken.
 *
 * So: refusals are thrown as this, everything else keeps its 500.
 *
 * It lives here rather than reusing `RequestRefused` because that one is in `server/http/`, and
 * `server/backup/` may not import upward (ARCHITECTURE.md §1). The http layer translates.
 */
export class BackupRefused extends Error {
  override readonly name = 'BackupRefused'
}
