import { ZodError } from 'zod'

import { BackupRefused } from '../backup/refusal.ts'
import { WriteRefused } from '../repository/refusals.ts'
import { RequestRefused } from './images.ts'

/**
 * Turn a rejected write into a 400 rather than a 500.
 *
 * Three layers below here refuse bad data on purpose: `CardSchema` applies the kind-conditional
 * rules to the assembled row, the DB `CHECK`/`FOREIGN KEY` constraints refuse it again, and an
 * upload that is too big or not an image type we store is turned away at the edge. All of them
 * throw. Without this, a person typing a profit onto a Note would see a server error — the app
 * looking broken when in fact it worked exactly as designed. Anything we do not recognise is a
 * real fault and keeps its 500.
 */
export function toErrorResponse(error: Error): { status: 400 | 409 | 500; body: { error: string } & Readonly<Record<string, unknown>> } {
  // Already phrased for a person, and already the answer to "why was that refused?".
  //
  // `BackupRefused` is the same thing thrown from a layer that may not import this one
  // (ARCHITECTURE.md §1) — a damaged backup, a missing screenshot, nothing to restore. It is
  // listed here rather than being wrapped at the route so that a genuine fault during a restore,
  // a full disk say, keeps its 500 instead of being dressed up as the user's mistake (D-025).
  //
  // `WriteRefused` likewise — one base for every repository rule a CHECK cannot express (a trade from a
  // note, D-091; a second fill of one MT5 object, D-235; a second account on one login, D-244).
  // A refusal with a code (PAUSE-1, D-1120): the page turns the code into his words (C3); the English stays for the log.
  if (error instanceof WriteRefused && error.coded !== null) return { status: 409, body: { error: error.message, refused: error.coded.code, ...error.coded.detail } }

  if (
    error instanceof RequestRefused ||
    error instanceof BackupRefused ||
    error instanceof WriteRefused
  ) {
    return { status: 400, body: { error: error.message } }
  }

  if (error instanceof ZodError) {
    const issue = error.issues[0]
    const where = issue?.path.join('.')
    return {
      status: 400,
      body: { error: where ? `${where}: ${issue?.message ?? 'invalid'}` : 'invalid request' },
    }
  }

  const code: unknown = (error as { code?: unknown }).code
  if (typeof code === 'string' && code.startsWith('SQLITE_CONSTRAINT')) {
    return { status: 400, body: { error: error.message } }
  }

  return { status: 500, body: { error: 'internal error' } }
}

/**
 * **A 500 leaves its trace in the server's log** (UX-8 B3, D-981). The statistics page said «internal error» on
 * 2026-11-04 and `journal-server.log` held nothing to say why: the handler answered and forgot. Now every fault the
 * handler does not recognise is written — the request and the stack — to stderr, which `journal-server.cmd` sends
 * to that log. The answer itself is unchanged: the person still sees no stack.
 */
export function faultLine(method: string, path: string, error: Error): string {
  return `[500] ${method} ${path}: ${error.stack ?? `${error.name}: ${error.message}`}`
}
