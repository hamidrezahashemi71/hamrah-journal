import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SetupInUse } from '../../../shared/schemas/setup.ts'
import { SETUPS_BEFORE_0029 } from '../../../shared/settings-before-0029.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { SettingsListsContext } from '../settings/lists.ts'
import { playChoices } from './choices.ts'
import { PlayChips } from './PlayChips.tsx'

/**
 * **Which play — one press** (PLAY-1A, D-992). Pure helpers + static markup (D-034). Red-proofs, each against this file
 * alone: a retired version offered; the version a card names dropped when retired; «بدون پلی» left out.
 */
const AT = '2026-11-13T08:00:00Z'
const setup = (id: string, name: string, version: string, retired_at: string | null = null): SetupInUse => ({
  id, name, version, description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at, created_at: AT, updated_at: AT, checklist: [], cards: 0,
})
const LIST: SetupInUse[] = [setup('p1', 'PLAY-1', '1'), setup('p2', 'PLAY-2', '0'), setup('old', 'SP2L', '0.9', AT), { ...(SETUPS_BEFORE_0029[1] as SetupInUse), cards: 0 }]

describe('the plays a press can choose', () => {
  it('is every version he still trades, in the list’s order, then «بدون پلی» last', () => {
    expect(playChoices(LIST, null)).toEqual([{ value: 'p1', title: 'PLAY-1 v1' }, { value: 'p2', title: 'PLAY-2 v0' }, { value: 'NONE', title: null }])
  })

  it('keeps the retired version a card already names', () => {
    expect(playChoices(LIST, 'old').map((choice) => choice.value)).toEqual(['p1', 'p2', 'old', 'NONE'])
  })
})

describe('the chips as drawn', () => {
  const draw = (value: string, error?: string, language: 'fa' | 'en' = 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language },
      createElement(SettingsListsContext, { value: { setups: LIST, sources: [], reload: () => undefined } },
        createElement(PlayChips, { name: 'plan-play', value, onChange: () => undefined, error }))))

  it('names the field «پلی», one chip per play and «بدون پلی», the pressed one aria-pressed', () => {
    const markup = draw('NONE')
    expect(markup).toContain('>پلی<')
    expect([...markup.matchAll(/data-chip="([^"]+)"/g)].map((match) => match[1])).toEqual(['p1', 'p2', 'NONE'])
    expect(markup).toMatch(/aria-pressed="true"[^>]*data-chip="NONE"[^>]*>بدون پلی</)
  })

  it('says a refusal under the chips, in words', () => {
    expect(draw('', 'یک پلی انتخاب کنید — یا «بدون پلی».')).toMatch(/role="alert"[^>]*data-play-error[^>]*>یک پلی انتخاب کنید — یا «بدون پلی».</)
    expect(draw('p1')).not.toContain('data-play-error')
  })
})
