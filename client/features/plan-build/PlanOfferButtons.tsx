import { useState } from 'react'

import type { CardPlanOffer, PlanOffer } from '../../../shared/plan-build/offer.ts'
import type { Derivation } from '../../../shared/plan-build/derive.ts'
import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { AI_CHAT_WORDS } from '../ai-chat/locale/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { readBuildInputs, readPlanBuild } from './api.ts'
import { buildPlanSeed } from './buildSeed.ts'
import { PLAN_BUILD_WORDS } from './locale/index.ts'
import styles from './PlanBuild.module.css'

type Side = 'LONG' | 'SHORT'

/**
 * **«ساخت #plan» — one press, a whole plan** (PLAN-3 item 2, D-839): on a saved #analysis card and in «گفت‌وگو», for
 * one chat scenario (its side Claude's) or each morning zone («#plan خرید» / «#plan فروش» — the side his press, never
 * guessed). The press reads the facts and the panel's inputs, derives the plan and opens the ordinary plan form on it;
 * nothing is written until he saves (S2: one press per decision). While it reads, the pressed button says so (S4);
 * a refusal is a toast with its reason, and what the pack could not give is said once, as he arrives in the form.
 */
/** What the press reads: Claude's answer, or a saved card holding a scenario he wrote himself (UX-7 item 8, D-843). */
export type PlanBuildSource = { readonly message_id: string } | { readonly card_id: string }

export function PlanOfferButtons({ accountId, source, offer, instruments, onPlan }: {
  accountId: string
  source: PlanBuildSource
  offer: PlanOffer
  instruments: readonly Instrument[]
  onPlan: (seed: CardSeed) => void
}) {
  const words = useWords(PLAN_BUILD_WORDS)
  const chat = useWords(AI_CHAT_WORDS)
  const say = useToast()
  const [reading, setReading] = useState<string | null>(null)

  const bodyOf = (facts: PlanBuildFacts, item: number): string => {
    const zone = offer.holds === 'ZONES' ? offer.zones[item] : undefined
    if (zone !== undefined) return `${chat.morning.sources[zone.source]}: ${zone.level} (${zone.low}–${zone.high})`
    return facts.trigger === null ? '' : `${chat.trigger}: ${facts.trigger}`
  }
  const gapsOf = (derivation: Derivation, facts: PlanBuildFacts): string[] => [
    ...(derivation.gaps.entry === 'NOT_IN_PACK' && facts.refused_figure !== null ? [words.gap.NOT_IN_PACK(facts.refused_figure)] : []),
    ...(derivation.gaps.stop === 'NO_ATR' || derivation.gaps.stop === 'NOT_POSITIVE' ? [words.gap[derivation.gaps.stop]] : []),
    ...(derivation.gaps.target === 'NO_NEXT_LEVEL' ? [words.gap.NO_NEXT_LEVEL] : []),
  ]

  async function press(item: number, side: Side | null, key: string): Promise<void> {
    setReading(key)
    try {
      const request = 'card_id' in source ? { account_id: accountId, card_id: source.card_id, item: 0 as const } : { account_id: accountId, message_id: source.message_id, item }
      const [answer, inputs] = await Promise.all([readPlanBuild(request), readBuildInputs(accountId)])
      if (!answer.ok) {
        say({ key: 'plan-build', tone: 'error', text: words.failed(words.refusal[answer.reason]) })
        return
      }
      const built = buildPlanSeed(answer.facts, side ?? answer.facts.direction ?? 'LONG', { ...inputs, instruments }, bodyOf(answer.facts, item))
      const gaps = gapsOf(built.derivation, answer.facts)
      if (gaps.length > 0) say({ key: 'plan-build-gaps', tone: 'info', text: gaps.join(' ') })
      onPlan(built.seed)
    } catch {
      say({ key: 'plan-build', tone: 'error', text: words.failed(words.refusal.UNREACHABLE) })
    } finally {
      setReading(null)
    }
  }

  const button = (key: string, label: string, item: number, side: Side | null) => (
    <Button key={key} size="sm" variant="ghost" disabled={reading !== null} onClick={() => void press(item, side, key)} data-plan-build={key} aria-busy={reading === key}>
      {reading === key ? words.reading : label}
    </Button>
  )

  if (offer.holds === 'SCENARIO') return <span className={styles.offer}>{button('scenario', words.scenario, 0, null)}</span>
  return (
    <ul className={styles.zones} data-plan-zones>
      {offer.zones.map((zone, item) => (
        <li key={zone.source} className={styles.zone} data-plan-zone={zone.source}>
          <span dir="auto">{chat.morning.sources[zone.source]}</span>{' '}
          <span className="tabular" dir="ltr">{zone.level}</span>
          {button(`${zone.source}-LONG`, words.zone.LONG, item, 'LONG')}
          {button(`${zone.source}-SHORT`, words.zone.SHORT, item, 'SHORT')}
        </li>
      ))}
    </ul>
  )
}

/**
 * «ساخت #plan» under a saved answer's card (PLAN-3), or under a card holding a scenario he wrote (UX-7 item 8, D-843) —
 * only where the day page can open a seeded plan form. Moved here from `CardList` (READ-1), for its length ceiling.
 */
export function cardOfferButtons(cardId: string, offer: CardPlanOffer | undefined, accountId: string, instruments: readonly Instrument[], onPlan: ((seed: CardSeed) => void) | undefined) {
  if (offer === undefined || onPlan === undefined) return undefined
  const source = offer.message_id === null ? { card_id: cardId } : { message_id: offer.message_id }
  return <PlanOfferButtons accountId={accountId} source={source} offer={offer.offer} instruments={instruments} onPlan={onPlan} />
}
