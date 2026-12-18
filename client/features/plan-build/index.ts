/** «ساخت پلن» (PLAN-3, D-836 …) — what another feature may use: the panel's lots and the inputs they are read from. */
export { panelLots, type BuildInputs } from './buildSeed.ts'
export { readBuildInputs } from './api.ts'
/** The plan form's own parts (FAST-PLAN-1, D-1210): what «ساخت #plan» derived, the 1R target, the labels and their namer. */
export { PlanBuildFields, priceNotesOf, SourceLabel, useNamer } from './PlanBuildParts.tsx'
export { usePlanBuildForm } from './usePlanBuildForm.ts'
export { useOneRTarget } from './useOneRTarget.tsx'
