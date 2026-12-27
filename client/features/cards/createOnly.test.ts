import { createElement } from 'react'
import type * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { CreateCardInputSchema, UpdateCardInputSchema } from '../../../shared/schemas/card-input.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { CREATE_ONLY_KEYS, retryInputOf } from './createOnly.ts'
import type { CardWriteInput } from './kinds/types.ts'
import { useCardWrite } from './useCardWrite.ts'

/**
 * **A save tried again after its pictures failed** (GATE 3's rider; found by SCAN-2's review) — asked of the server's own strict
 * patch, so what a form sends once can never again be what refuses the retry.
 *
 * Red-proofs, this file alone: a key left off the list; the retry sent as the create was; an editable column dropped with them;
 * the hook sending the input whole.
 */
const held = vi.hoisted((): { written: unknown; sent: { readonly how: string; readonly input: Record<string, unknown> }[] } => ({ written: null, sent: [] }))
// Two presses are two renders of the hook, and static markup keeps no state between them (D-034): its one state is held here.
vi.mock('react', async (original) => ({ ...(await original<typeof React>()), useState: (first: unknown) => [held.written ?? first, (next: unknown) => { held.written = next }] }))
vi.mock('../../design/index.ts', () => ({ useToast: () => () => undefined }))
vi.mock('../attach/index.ts', () => ({ ATTACH_WORDS: { en: {}, fa: {} } }))
vi.mock('./api.ts', () => {
  const answer = (how: string, input: Record<string, unknown>) => { held.sent.push({ how, input }); return Promise.resolve({ card: { id: 'c1' }, revision: 1 }) }
  return { createCard: (input: Record<string, unknown>) => answer('create', input), updateCard: (_id: string, input: Record<string, unknown>) => answer('update', input) }
})

const BUILT = {
  body: 'x', day: '2026-12-25', occurred_at: '2026-12-25T17:00:00.000+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000,
  grade: 'A', invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 414_000,
} as const
const ONCE = { signal_id: '11111111-1111-4111-8111-000000000001', outside: { source: 'PLAN_BLOCK', format_version: 1, block_sha256: 'a1'.repeat(32), seen_at: '2026-12-25T13:30:00.000Z' }, trigger_required: 1, plan_sources: null, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1200 } as const

describe('the retry of a create', () => {
  it('is taken by the strict patch, which refuses the create’s own input — and keeps everything he may edit', () => {
    const input = { ...BUILT, ...ONCE } as unknown as CardWriteInput
    expect(UpdateCardInputSchema.safeParse(input).success).toBe(false)
    const retry = UpdateCardInputSchema.safeParse(retryInputOf(input))
    expect(retry.error?.issues ?? []).toEqual([])
    expect(retry.data).toEqual(BUILT)
  })

  it('leaves any other key the patch does not know to the server’s refusal', () => {
    const retry = retryInputOf({ ...BUILT, mt5_ticket: 'DEAL:1' } as unknown as CardWriteInput)
    expect(UpdateCardInputSchema.safeParse(retry).success).toBe(false)
  })

  it('names every key a create takes and a patch refuses — or says here why no form’s own input carries it', () => {
    // The write adds the first four beside the input; MetaTrader's are a sync's; no form sends any of them in its payload.
    const NOT_A_FORMS = ['account_id', 'kind', 'from_plan_card_id', 'under_card_id', 'mt5_ticket', 'plan_source', 'commission_minor', 'swap_minor', 'mt5_broker_time']
    const patch = Object.keys(UpdateCardInputSchema.shape)
    const once = Object.keys(CreateCardInputSchema.shape).filter((key) => !patch.includes(key))
    expect(once.sort()).toEqual([...CREATE_ONLY_KEYS, ...NOT_A_FORMS].sort())
  })

  it('is what the second press sends, once the first one wrote the card and its pictures failed', async () => {
    const press = async (attach: () => Promise<void>): Promise<void> => {
      let submit: ReturnType<typeof useCardWrite>['handleSubmit'] | undefined
      const Form = (): null => {
        submit = useCardWrite({ accountId: 'a', card: undefined, kindId: 'PLAN', source: undefined, onSaved: () => undefined, onCancel: () => undefined }).handleSubmit
        return null
      }
      renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(Form)))
      await submit?.({ ...BUILT, ...ONCE }, attach)
    }
    await expect(press(() => Promise.reject(new Error('the picture')))).rejects.toThrow('the picture')
    await press(() => Promise.resolve())
    expect(held.sent.map(({ how }) => how)).toEqual(['create', 'update'])
    expect(held.sent[0]?.input).toMatchObject(ONCE)
    expect(held.sent[1]?.input).toEqual(BUILT)
  })
})
