import { describe, expect, it } from 'vitest'

import { RULE_IDS } from '../live-guard/facts.ts'
import { MISTAKE_IDS, mistakeProposals, MISTAKES, SUSPECT_RULES } from './index.ts'

/**
 * **The mistake registry, and the tags the guard's alerts offer** (session 6, the brief's item 4). Pure: the cards and
 * the alerts are data.
 *
 * Red-proofs, each run against this file alone (four): a card matched by a number inside another position's
 * (`POSITION:71` for `7`); a tag the card already carries offered again; a card with no position offered one; a group
 * subject (`111+222`) not read — each turned a case below red.
 */
const card = (more: { id?: string; mt5_position_ticket?: string | null; mistake_tags?: readonly string[] | null } = {}) =>
  ({ id: 'card-1', mt5_position_ticket: 'POSITION:7', mistake_tags: null, ...more })
const fired = (rule: string, subject = 'POSITION:7') => ({ rule, subject })

describe('the mistake registry', () => {
  it('holds the eleven of the brief and RES-1’s PRE_SPEND (STATS-1A, D-901), each id once, and proposes only by a rule the guard has', () => {
    expect(MISTAKE_IDS).toEqual([
      'ENTERED_EARLY', 'CHASED', 'NO_STOP', 'MOVED_STOP', 'EXITED_EARLY', 'IGNORED_EXIT_PLAN', 'OVERSIZED', 'REVENGE', 'OUTSIDE_HOURS', 'IGNORED_NEWS', 'ADDED_TO_LOSER',
      'PRE_SPEND',
    ])
    expect(new Set(MISTAKE_IDS).size).toBe(MISTAKE_IDS.length)
    for (const mistake of MISTAKES) if (mistake.proposedBy !== null) expect(RULE_IDS).toContain(mistake.proposedBy)
  })

  it('maps the six rules he named, and no other', () => {
    expect(Object.fromEntries(MISTAKES.flatMap((mistake) => (mistake.proposedBy === null ? [] : [[mistake.proposedBy, mistake.id]])))).toEqual({
      R3: 'NO_STOP', R16: 'MOVED_STOP', R4: 'OVERSIZED', R5: 'REVENGE', R7: 'OUTSIDE_HOURS', R10: 'ADDED_TO_LOSER',
    })
  })

  it('SMB7-A: the journal’s three rules suggest the three tags that already said them (R1), each rule owned once', () => {
    expect(Object.fromEntries(MISTAKES.flatMap((mistake) => (mistake.suspectedBy === null ? [] : [[mistake.suspectedBy, mistake.id]])))).toEqual({
      CHASE: 'CHASED', EARLY_EXIT: 'EXITED_EARLY', STOP_WIDENED: 'MOVED_STOP',
    })
    // Every rule has exactly one registry owner, and nothing names a rule there is not (scope-warden's redirect).
    for (const rule of SUSPECT_RULES) expect(MISTAKES.filter((mistake) => mistake.suspectedBy === rule), rule).toHaveLength(1)
    expect(MISTAKES.every((mistake) => mistake.suspectedBy === null || (SUSPECT_RULES as readonly string[]).includes(mistake.suspectedBy))).toBe(true)
  })

  it('SMB7-A: the core tags — Holden’s #3 chasing and #6’s two halves — are exactly the three the journal suggests', () => {
    expect(MISTAKES.filter((mistake) => mistake.core).map((mistake) => mistake.id)).toEqual(['CHASED', 'MOVED_STOP', 'EXITED_EARLY'])
  })
})

describe('mistakeProposals', () => {
  it.each([
    ['R3', 'NO_STOP'], ['R16', 'MOVED_STOP'], ['R4', 'OVERSIZED'], ['R5', 'REVENGE'], ['R7', 'OUTSIDE_HOURS'], ['R10', 'ADDED_TO_LOSER'],
  ] as const)('offers the tag of %s on the card whose position it alerted on', (rule, mistake) => {
    expect(mistakeProposals([card()], [fired(rule)])).toEqual([{ card_id: 'card-1', mistake, rule }])
  })

  it('offers nothing for a rule with no tag, and nothing on another position’s card — a longer number is another position', () => {
    expect(mistakeProposals([card()], [fired('R1', ''), fired('R6', ''), fired('R17')])).toEqual([])
    expect(mistakeProposals([card()], [fired('R3', 'POSITION:71'), fired('R3', 'POSITION:17')])).toEqual([])
  })

  it('reads a group subject: R4 names every open position of the symbol and side, and each card is offered it', () => {
    const cards = [card({ id: 'a', mt5_position_ticket: 'POSITION:111' }), card({ id: 'b', mt5_position_ticket: 'POSITION:222' }), card({ id: 'c', mt5_position_ticket: 'POSITION:22' })]
    expect(mistakeProposals(cards, [fired('R4', '111+222')])).toEqual([
      { card_id: 'a', mistake: 'OVERSIZED', rule: 'R4' },
      { card_id: 'b', mistake: 'OVERSIZED', rule: 'R4' },
    ])
  })

  it('never offers a tag the card already carries, and offers the others still', () => {
    expect(mistakeProposals([card({ mistake_tags: ['NO_STOP'] })], [fired('R3'), fired('R16')])).toEqual([{ card_id: 'card-1', mistake: 'MOVED_STOP', rule: 'R16' }])
  })

  it('offers nothing on a card he typed: it names no position, so no alert is about it', () => {
    expect(mistakeProposals([card({ mt5_position_ticket: null })], [fired('R3'), fired('R4', '7+8')])).toEqual([])
  })

  it('offers one tag once, however many times and on however many days its rule fired', () => {
    expect(mistakeProposals([card()], [fired('R3'), fired('R3'), fired('R3')])).toHaveLength(1)
  })
})
