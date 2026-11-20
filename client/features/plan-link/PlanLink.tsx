import { useState } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import { linkCandidates } from '../../../shared/card-kinds/link.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, Select, useToast } from '../../design/index.ts'
import { useDayCards } from '../cards/dayCards.ts'
import { useKindNoun } from '../cards/kinds/index.ts'
import { clockTime } from '../cards/time.ts'
import { linkToPlan } from './api.ts'
import { PLAN_LINK_WORDS } from './locale/index.ts'
import { usePlanLinks } from './planLinks.ts'
import styles from './PlanLink.module.css'

/**
 * **A recorded trade's plan, named after the card was written** (5L-B-fix; owner's ruling, 2026-10-11). The automatic
 * recording writes a `#trade` at the entry with no plan unless a ticket names one, so the link is his to make — once:
 * the server fills the column only while it is empty, and refuses another plan afterwards.
 *
 * Two controls over one write (`linkToPlan`): the proposal on the card, when exactly one plan of his fits, and the
 * field in the trade's form, where he chooses among his open plans. Neither is part of the form's save. A refusal is
 * said where each control says things: the proposal's in a toast (D-818), the field's under the field.
 */
function useLinking(onLinked: () => void, onRefused: (text: string | null) => void) {
  const [busy, setBusy] = useState(false)

  /** The card as the link left it — or null, with the refusal said. */
  const link = async (cardId: string, planId: string): Promise<Card | null> => {
    setBusy(true)
    onRefused(null)
    try {
      const card = await linkToPlan(cardId, planId)
      onLinked()
      return card
    } catch (cause) {
      onRefused(cause instanceof Error ? cause.message : String(cause))
      return null
    } finally {
      setBusy(false)
    }
  }
  return { busy, link }
}

/** **"Link to your Plan of 15:21"** — on a card the server proposes one plan for; nothing on every other card. */
export function LinkPlanButton({ card }: { card: Pick<Card, 'id' | 'kind'> }) {
  const words = useWords(PLAN_LINK_WORDS)
  const { proposals, onLinked } = usePlanLinks()
  const say = useToast()
  const nounOf = useKindNoun()
  const { busy, link } = useLinking(onLinked, (text) => { if (text !== null) say({ key: `plan-link-${card.id}`, tone: 'error', text }) })
  const proposal = proposals.find((one) => one.trade_id === card.id)
  const source = getCardKind(card.kind).linkedFrom
  if (proposal === undefined || source === null) return null

  return (
    <Button size="sm" variant="ghost" disabled={busy} data-plan-proposal onClick={() => { void link(card.id, proposal.plan_id) }}>
      {words.propose(nounOf(source), clockTime(proposal.plan_occurred_at))}
    </Button>
  )
}

/**
 * **The plan it came from, in the trade's form** — a select of his open plans and one button while the card names
 * none; the plan's own line once it does. Only on a card that exists: a new trade takes its plan from "Record the
 * trade". A plan filed on another day than the one on screen is not named here — the link holds, the line is silent.
 *
 * `onLinkedCard` hands the form the card as the link left it: the link may have given it the plan's setup (D-536), and
 * a form still holding the card as it opened would save that setup away again.
 */
export function PlanLinkField({ card, onLinkedCard }: { card: Card | undefined; onLinkedCard?: (linked: Card) => void }) {
  const words = useWords(PLAN_LINK_WORDS)
  const { openPlans, onLinked } = usePlanLinks()
  const dayCards = useDayCards()
  const [error, setError] = useState<string | null>(null)
  const { busy, link } = useLinking(onLinked, setError)
  const [chosen, setChosen] = useState('')
  const [linked, setLinked] = useState<Card | null>(null)
  const nounOf = useKindNoun()

  const source = card === undefined ? null : getCardKind(card.kind).linkedFrom
  if (card === undefined || source === null) return null
  const kindName = nounOf(source)

  const plan = linked ?? (card.from_plan_card_id === null ? null : dayCards.find((one) => one.id === card.from_plan_card_id) ?? null)
  if (plan !== null) return <p className={styles.line} data-plan-linked dir="auto">{words.linked(kindName, clockTime(plan.occurred_at))}</p>
  const options = linkCandidates(openPlans, card.kind)
  if (card.from_plan_card_id !== null || options.length === 0) return null

  const linkChosen = async (): Promise<void> => {
    const target = options.find((one) => one.id === chosen)
    const after = target === undefined ? null : await link(card.id, target.id)
    if (target === undefined || after === null) return
    setLinked(target)
    onLinkedCard?.(after)
  }
  return (
    <Field label={words.label} note={words.hint} {...(error !== null ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <div className={styles.row}>
          <Select id={id} aria-describedby={describedBy} invalid={invalid} value={chosen} data-plan-link onChange={(event) => { setChosen(event.target.value) }}>
            <option value="">—</option>
            {options.map((one) => <option key={one.id} value={one.id}>{[one.day, clockTime(one.occurred_at), one.symbol ?? ''].join(' ').trim()}</option>)}
          </Select>
          <Button size="sm" disabled={chosen === '' || busy} data-plan-link-confirm onClick={() => { void linkChosen() }}>{words.link}</Button>
        </div>
      )}
    </Field>
  )
}
