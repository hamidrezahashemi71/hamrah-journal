import { describe, expect, it } from 'vitest'

import { draftFlags } from './draft-flags.ts'

/**
 * Red-proofs, each against this file alone: the `!== ''` dropped (an empty answer counted as the draft's); the equality
 * made with runs of whitespace collapsed on both sides (a line he edited by one space counted as Claude's); only the
 * first draft read (`drafts[0]`, the newest — the earlier draft's line read as his).
 */
const DRAFT = { best: 'منتظر ستاپ ماندم', mistake: 'ورود زود', tomorrow: 'فقط از پلن' }

describe('the draft flags', () => {
  it('mark an answer saved exactly as the draft wrote it', () => {
    expect(draftFlags(DRAFT, [DRAFT])).toEqual({ best_from_draft: 1, mistake_from_draft: 1, tomorrow_from_draft: 1 })
  })

  it('leave an edited answer his — by one character too', () => {
    expect(draftFlags({ ...DRAFT, best: 'منتظر ستاپ ماندم.', mistake: 'ورود  زود' }, [DRAFT])).toEqual({ best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 1 })
  })

  it('never count an empty answer as the draft’s, even against an empty draft line', () => {
    expect(draftFlags({ ...DRAFT, mistake: '' }, [{ ...DRAFT, mistake: '' }]).mistake_from_draft).toBe(0)
  })

  it('keep a line from an earlier draft Claude’s after a later draft worded it otherwise (M2)', () => {
    const later = { best: 'صبر کردم', mistake: 'ورود زودهنگام', tomorrow: 'فقط از پلن' }
    expect(draftFlags(DRAFT, [later, DRAFT])).toEqual({ best_from_draft: 1, mistake_from_draft: 1, tomorrow_from_draft: 1 })
  })

  it('count every answer his when there is no draft', () => {
    expect(draftFlags(DRAFT, [])).toEqual({ best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0 })
  })
})
