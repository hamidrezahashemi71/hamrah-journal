import type { Context } from 'hono'

import { REVISION_HEADER } from '../../shared/card-revisions/header.ts'

/** Say which revision a write landed in, for the rest of its save to join (D-604); nothing when it changed nothing. */
export function setRevisionHeader(c: Context, revisionId: number | null): void {
  if (revisionId !== null) c.header(REVISION_HEADER, String(revisionId))
}
