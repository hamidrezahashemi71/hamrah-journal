import { useState } from 'react'

import type { Derivation } from '../../../shared/plan-build/derive.ts'
import type { PlanBuildFacts, PlanBuildRequest } from '../../../shared/plan-build/facts.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useToast } from '../../design/index.ts'
import { usePlanBirth } from '../day-pause/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { readBuildInputs, readPlanBuild } from './api.ts'
import { buildPlanSeed, withPrepPlay } from './buildSeed.ts'
import type en from './locale/en.ts'
import { PLAN_BUILD_WORDS } from './locale/index.ts'

type Side = 'LONG' | 'SHORT'

/**
 * **One press of «ساخت #plan»** (PLAN-3 item 2, D-839) — shared by the #analysis card's buttons and the prep card's
 * (PREP-1). The press reads the facts and the panel's inputs, derives the plan and opens the ordinary plan form on it;
 * nothing is written until he saves (S2). While it reads, the pressed button says so (S4); a refusal is a toast with
 * its reason, and what could not be filled is said once, as he arrives in the form. Lifted out of `PlanOfferButtons`
 * when the prep card became its second caller.
 */
export function gapLines(derivation: Derivation, facts: PlanBuildFacts, words: Words<typeof en>): string[] {
  const gaps = derivation.gaps
  if (gaps.stop === 'AFTER_TRIGGER') return [words.gap.AFTER_TRIGGER]
  return [
    ...(gaps.entry === 'NOT_IN_PACK' && facts.refused_figure !== null ? [words.gap.NOT_IN_PACK(facts.refused_figure)] : []),
    ...(gaps.stop === 'NO_ATR' || gaps.stop === 'NOT_POSITIVE' ? [words.gap[gaps.stop]] : []),
    ...(gaps.target === 'NO_NEXT_LEVEL' ? [words.gap.NO_NEXT_LEVEL] : []),
  ]
}

export interface PlanPress {
  /** The key of the button whose press is reading, or null. */
  readonly reading: string | null
  /** Why no plan can be made now — the day is paused (PAUSE-1, D-1124): each «ساخت #plan» drawn `aria-disabled` with it. */
  readonly shut: string | null
  readonly press: (key: string, request: PlanBuildRequest, side: Side | null, bodyOf: (facts: PlanBuildFacts) => string) => Promise<void>
}

export function usePlanPress(accountId: string, instruments: readonly Instrument[], onPlan: (seed: CardSeed) => void): PlanPress {
  const words = useWords(PLAN_BUILD_WORDS)
  const say = useToast()
  const { setups } = useSettingsLists()
  const [reading, setReading] = useState<string | null>(null)
  const shut = usePlanBirth(accountId)

  async function press(key: string, request: PlanBuildRequest, side: Side | null, bodyOf: (facts: PlanBuildFacts) => string): Promise<void> {
    if (shut !== null) return // a shut door opens nothing: its tooltip already says why
    setReading(key)
    try {
      const [answer, inputs] = await Promise.all([readPlanBuild(request), readBuildInputs(accountId)])
      if (!answer.ok) {
        say({ key: 'plan-build', tone: 'error', text: words.failed(words.refusal[answer.reason]) })
        return
      }
      const built = buildPlanSeed(answer.facts, side ?? answer.facts.direction ?? 'LONG', { ...inputs, instruments }, bodyOf(answer.facts))
      const gaps = gapLines(built.derivation, answer.facts, words)
      if (gaps.length > 0) say({ key: 'plan-build-gaps', tone: 'info', text: gaps.join(' ') })
      // A prep level's plan opens with the day's play pressed (PLAY-1A, D-992); every other plan asks him.
      onPlan(withPrepPlay(built.seed, answer.facts, setups))
    } catch {
      say({ key: 'plan-build', tone: 'error', text: words.failed(words.refusal.UNREACHABLE) })
    } finally {
      setReading(null)
    }
  }

  return { reading, shut, press }
}
