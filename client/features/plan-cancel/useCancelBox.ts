import { useEffect, useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanRules } from '../../../shared/schemas/plan-rules.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { readQuote } from '../calculator/quoteApi.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { boxColumns, boxDraft, boxFromDraft, boxOf, boxProblems, levelText, openedFrom, openingNow, type BidRead, type BoxColumns, type BoxProblem, type BoxTexts, type Opening } from './box.ts'
import { PLAN_CANCEL_WORDS } from './locale/index.ts'

/** How often the form reads MetaTrader's Bid while the box holds a level — the «already passed» refusal's ten seconds, halved. */
const BID_EVERY_MS = 5_000

export interface CancelBox {
  readonly texts: BoxTexts
  /** What the untouched parts hold: the card's own figures on an edit, «ساخت #plan»'s invalidation on a new plan. */
  readonly opening: Opening
  /** The structure «ساخت #plan» put the invalidation at — what «از ساختار» is said against (P2); null when nothing derived it. */
  readonly structure: number | null
  readonly scale: number | null
  readonly set: (next: Partial<BoxTexts>) => void
  readonly draftValues: Record<string, string>
  readonly baselineValues: Record<string, string>
  readonly restore: (values: Readonly<Record<string, string>>) => void
  readonly columns: () => BoxColumns
  /** The box's refusals in words, keyed by column — merged into the form's errors on save. */
  readonly errors: (entryScaled: number | null, direction: Direction | null) => Record<string, string>
}

/**
 * **The «لغو ساختاری» box's state on the plan form** (PLAN-CANCEL-1A) — its texts in the form's draft (UX rule 4), and
 * MetaTrader's Bid read while it holds a level, so «قیمت از این سطح گذشته است» is judged on a quote at most ten seconds old
 * (his ruling of 13:32). No read, or a stale one: not judged (scope-warden), nothing said.
 */
export function useCancelBox({ card, seed, scale, accountId, symbol, rules }: {
  /** A new plan's opening values: read for the box only when they came from outside text (`openedFrom`). */
  readonly seed?: Parameters<typeof openedFrom>[1]
  readonly card: Card | undefined; readonly scale: number | null; readonly accountId: string; readonly symbol: string | null
  /** What «ساخت #plan» derives for this plan (`rulesFor`); only a new plan's seeds the box. */
  readonly rules: Pick<PlanRules, 'invalidation_kind' | 'invalidation_level_scaled'> | null
}): CancelBox {
  const words = useWords(PLAN_CANCEL_WORDS)
  const risk = useWords(RISK_WORDS)
  const [from] = useState(() => openedFrom(card, seed))
  const [first] = useState(() => boxOf(from))
  const [texts, setTexts] = useState(first)
  const [bid, setBid] = useState<BidRead | null>(null)
  // Never a scaled integer turned into text before the scale is known (data-integrity-reviewer's M-1): the figures stay figures.
  const derived = rules?.invalidation_kind == null || rules.invalidation_level_scaled == null ? null : { rule: rules.invalidation_kind, level_scaled: rules.invalidation_level_scaled }
  const opening = openingNow({ card, from, onItsSymbol: symbol === (seed?.symbol ?? null), derived })
  const structure = card === undefined ? (derived?.level_scaled ?? null) : (card.plan_sources?.structure_scaled ?? null)
  const watching = levelText(texts, opening, scale).trim() !== '' && symbol !== null && accountId !== ''

  useEffect(() => {
    if (!watching || symbol === null) return undefined
    const abort = new AbortController()
    const read = (): void => {
      readQuote(accountId, symbol, abort.signal).then(
        (answer) => { setBid(answer.state === 'present' ? { bidScaled: answer.bid_scaled, atMs: Date.now() } : null) },
        () => { if (!abort.signal.aborted) setBid(null) },
      )
    }
    read()
    const timer = window.setInterval(read, BID_EVERY_MS)
    return () => { window.clearInterval(timer); abort.abort() }
  }, [watching, accountId, symbol])

  const say = (problem: BoxProblem): string => {
    if (problem.key === 'unreadable') return (scale === null ? null : risk.refuse.price(problem.text, scale)) ?? risk.refuse.awaitingScale
    if (problem.key === 'passed') return words.refuse.passed(problem.bid)
    if (problem.key === 'inv-side') return words.refuse.invSide[problem.side]
    return {
      'equals-entry': words.refuse.equalsEntry, 'needs-entry': words.refuse.needsEntry, 'reason-alone': words.refuse.reasonAlone,
      'reason-long': words.refuse.reasonLong, expiry: words.refuse.expiry, 'inv-kind': words.refuse.invKind,
    }[problem.key]
  }

  return {
    texts, opening, structure, scale,
    set: (next) => { setTexts((now) => ({ ...now, ...next })) },
    draftValues: boxDraft(texts),
    baselineValues: boxDraft(first),
    restore: (values) => { setTexts(boxFromDraft(values, first)) },
    columns: () => boxColumns(texts, opening, scale),
    errors: (entryScaled, direction) => Object.fromEntries(
      Object.entries(boxProblems(texts, opening, { scale, entryScaled, direction, bid, nowMs: Date.now() })).map(([column, problem]) => [column, say(problem)]),
    ),
  }
}
