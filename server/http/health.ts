import { Hono } from 'hono'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { BuildIdentity } from '../build-id.ts'

export interface HealthRouteDeps {
  dataRoot: string
  mediaRoot: string
  backupsRoot: string
  identity: BuildIdentity
  /** His journal or the simulator's (D-734) — WORK unless `main.ts` started a SIM journal. */
  instance?: JournalInstance
}

/**
 * **`GET /api/health` — say which journal you are, and which code is answering.** Moved out of `app.ts`
 * unchanged on day 22, when D-308's two fields would have taken that file past its ceiling.
 *
 * This exists to close a defect class that has now cost this project four separate bugs —
 * D-039, D-053, D-060, D-070 — with one shared root: *the harness's assumption about what it
 * was talking to was never itself verified.* D-070 is the sharpest. A stale
 * `node --watch server/main.ts` from an earlier session held the API port, pointed at the
 * **real** `data/`; the e2e run's own server could not bind and died quietly, Vite's proxy
 * forwarded every write to the old one, and 71 test accounts went into the actual journal —
 * while every single spec passed, because a perfectly good server was answering. It was just
 * the wrong one.
 *
 * Nothing in the suite could have caught that, because nothing in the suite ever asked. So
 * the e2e run now asks, once, before the first spec: is the data root the one I expect? That
 * is a few lines and it would have caught D-070 on run one.
 *
 * These are **resolved** paths, not configured ones — the answer to "where are you actually
 * writing", not "what were you told". `pid` is here for the same reason: when two servers are
 * in play, the port cannot tell them apart (they both want the same one) but the pid can.
 *
 * **`commit` and `build` answer "is the new code live?"** (D-308): what this process loaded, read once
 * at its start (`server/build-id.ts`) — never the tree as it is now.
 */
export function healthRoutes({ dataRoot, mediaRoot, backupsRoot, identity, instance = 'WORK' }: HealthRouteDeps) {
  return new Hono().get('/', (c) =>
    c.json({
      data_root: dataRoot,
      media_root: mediaRoot,
      backups_root: backupsRoot,
      pid: process.pid,
      // The folder this code runs from (DEPLOY-1, D-969): hamrah-live for his released journal.
      code_root: identity.root,
      commit: identity.commit,
      build: identity.build,
      instance,
    }),
  )
}
