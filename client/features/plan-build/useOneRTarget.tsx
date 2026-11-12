import { useEffect, useState, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { holdsOneR, type TargetRule } from '../../../shared/schemas/plan-marks.ts'
import type { PositionForm } from '../cards/risk/PositionForm.tsx'
import { openingOneR, oneRTextOf, stepOneR, twoRTextOf, type OneRState } from './oneRTarget.ts'
import { SourceLabel } from './PlanBuildParts.tsx'
import styles from './PlanBuild.module.css'
import type { Namer } from './sourceText.ts'

type PriceNotes = { readonly entry: ReactNode; readonly stop: ReactNode; readonly target: ReactNode } | undefined

/**
 * **The plan form's 1R target** (UX-8 A3, D-978) — `oneRTarget.ts`'s steps applied to the form: the target box follows
 * `2·entry − stop` until he types in it; the save writes `target_rule = 'AUTO_1R'` exactly when the box still holds the
 * journal's 1R price (the server and the table hold the same arithmetic). Under the box: «1R خودکار» while it follows
 * (P2), and the 2R price as a small line, shown, never stored. It never unlocks «ارسال» on a prep-born plan before its
 * trigger: that lock is S1's at the server (A2).
 */
export function useOneRTarget(position: PositionForm, card: Card | undefined) {
  const openingRule = card?.target_rule ?? null
  const scale = position.instrument?.price_scale ?? null
  const { direction, draft, texts } = position
  const autoText = oneRTextOf(direction, draft.entryScaled, draft.stopScaled, scale)
  const [state, setState] = useState<OneRState>(() => openingOneR(openingRule, texts.target, autoText, card !== undefined))

  useEffect(() => {
    const next = stepOneR(state, { target: texts.target, autoText })
    if (next.set !== null) position.setText('target', next.set)
    if (next.follows !== state.follows || next.lastAuto !== state.lastAuto || next.prevAuto !== state.prevAuto) {
      setState({ follows: next.follows, lastAuto: next.lastAuto, prevAuto: next.prevAuto })
    }
  }, [state, texts.target, autoText, position])

  const rule: TargetRule | null = state.follows && texts.target.trim() !== '' && holdsOneR({
    direction, entry_price_scaled: draft.entryScaled, stop_price_scaled: draft.stopScaled, target_price_scaled: draft.targetScaled,
  }) ? 'AUTO_1R' : null
  const twoR = twoRTextOf(direction, draft.entryScaled, draft.stopScaled, scale)

  return {
    rule,
    draftValues: { target_rule: rule ?? '' },
    baselineValues: { target_rule: openingRule ?? '' },
    restore: (values: Record<string, string>): void => {
      const follows = values.target_rule === 'AUTO_1R'
      setState({ follows, lastAuto: follows ? (values.target ?? '') : '', prevAuto: autoText })
    },
    /** The notes under the three prices, the target's carrying «1R خودکار» and the 2R line. */
    notes: (notes: PriceNotes, namer: Namer): PriceNotes => {
      const auto = rule === null ? null : <SourceLabel source={{ from: 'AUTO_1R' }} namer={namer} />
      const two = twoR === '' ? null : <span className={styles.source} dir="ltr" data-two-r>{namer.words.twoR(twoR)}</span>
      if (auto === null && two === null) return notes
      return { entry: notes?.entry ?? null, stop: notes?.stop ?? null, target: <>{auto ?? notes?.target}{two}</> }
    },
  }
}
