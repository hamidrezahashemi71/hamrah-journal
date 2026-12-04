/**
 * **The `signals` module's one door on the server** (SIG-HIST-1, D-1072; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §3 rule 5 —
 * core reaches a module only through a named seam). `server/live/mount.ts` — the composition root, core — takes the
 * module's passes and routes from here and nothing else of it: the shadow pass (SIG-A), SIG-C's weekly pass, the daily
 * outcomes pass (SIG-HIST-1, D-1073), and the routes under `/api/signals`. A new pass or route of the module is a line
 * here, never a new edge from core: the import ratchet (D-1054) counts this file's one edge in place of the two it
 * replaced (UX-11B4's precedent, "the edge moves up").
 */
export { createSignalPass, watchedOf, type Watched } from './pass.ts'
export { createSignalNotice, signalNoticeReads } from './notice.ts'
export { createEdgeHealthPass } from '../edge-health/pass.ts'
export { createOutcomeDaysPass } from '../edge-health/outcome-days-pass.ts'
export { SIGNALS_PATH, signalRoutes } from './routes.ts'
