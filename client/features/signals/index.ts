/**
 * **The `signals` module's one door in the client** (SIG-HIST-1, D-1072; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §3 rule 5).
 * Core pages take the shadow signals' pieces from here and nothing else of the folder: the day's box beside the day
 * (`DaySideColumn`) and its read; «آمار»'s «سیگنال‌های سایه» section (`StatsPage`, D-1076). One edge per importing page,
 * counted by the import ratchet (D-1054) in place of the file-to-file edges it replaced (UX-11B4's precedent, "the edge
 * moves up").
 */
export { useSignals } from './api.ts'
export { ShadowSignalsSection } from './ShadowSignalsSection.tsx'
export { SignalsBox } from './SignalsBox.tsx'
