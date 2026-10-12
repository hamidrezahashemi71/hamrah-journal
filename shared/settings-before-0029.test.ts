import { describe, expect, it } from 'vitest'

import { AiSourceSchema, foldSourceName, sourceNamed } from './schemas/ai-source.ts'
import { SetupSchema, type Setup } from './schemas/setup.ts'
import { AI_SOURCES_BEFORE_0029, cardsOfAnOlderBackup, SETUPS_BEFORE_0029, settingsIssues } from './settings-before-0029.ts'

/**
 * **A backup from before 0029, and what any backup's two lists must satisfy** (SET-1). Pure.
 *
 * That these constants ARE what migration 0029 seeds is `migrate-settings-tables.integration.test.ts`'s to hold,
 * against the real file; here, what is done with them.
 *
 * Red-proofs, each run against this file alone: a label matched with regard to case (`claude` became a third source);
 * a second spelling of an unknown label given a source of its own; a card with no label given a source; `author_label`
 * left on the card; an answer outside its setup's checklist let through; a card naming an absent setup let through; a
 * card naming an absent source let through; two sources of one name let through; `foldSourceName` folding more than
 * the 26 ASCII letters — each turned a case below red.
 */
const [CLAUDE, CHATGPT] = AI_SOURCES_BEFORE_0029.map((source) => source.id) as [string, string]
const AT = '2026-10-11T22:00:00+03:30'
const ids = (): (() => string) => {
  let made = 0
  return () => `0000000${String((made += 1))}-0000-4000-8000-000000000000`
}

describe('the lists every journal held', () => {
  it('are rows the schemas take, under ids that never change', () => {
    for (const setup of SETUPS_BEFORE_0029) expect(SetupSchema.safeParse(setup).success, setup.id).toBe(true)
    for (const source of AI_SOURCES_BEFORE_0029) expect(AiSourceSchema.safeParse(source).success, source.name).toBe(true)
    expect(SETUPS_BEFORE_0029.map((setup) => setup.id)).toEqual(['SP2L@1.0', 'NONE'])
    expect(AI_SOURCES_BEFORE_0029.map((source) => [source.id, source.name])).toEqual([
      ['a15c0000-0000-4000-8000-000000000001', 'Claude'],
      ['a15c0000-0000-4000-8000-000000000002', 'ChatGPT'],
    ])
  })
})

describe('a name, as the table compares it', () => {
  it('folds the 26 ASCII letters and nothing else — SQLite’s NOCASE, exactly', () => {
    expect(foldSourceName('ChatGPT')).toBe('chatgpt')
    expect(foldSourceName('CLAUDE 4')).toBe('claude 4')
    // `toLowerCase()` would fold these; the table's UNIQUE does not, so neither may this.
    expect(foldSourceName('ÉCLAIR')).toBe('Éclair')
    expect(foldSourceName('İstanbul')).toBe('İstanbul')
    expect(foldSourceName('هوش مصنوعی')).toBe('هوش مصنوعی')
  })

  it('finds a source by name whatever its capitals, and none for a name that differs otherwise', () => {
    expect(sourceNamed(AI_SOURCES_BEFORE_0029, 'claude')?.id).toBe(CLAUDE)
    expect(sourceNamed(AI_SOURCES_BEFORE_0029, 'CHATGPT')?.id).toBe(CHATGPT)
    expect(sourceNamed(AI_SOURCES_BEFORE_0029, 'Claude ')).toBeUndefined()
    expect(sourceNamed(AI_SOURCES_BEFORE_0029, 'Gemini')).toBeUndefined()
  })
})

describe('the cards of a backup from before 0029', () => {
  const card = (id: string, more: object) => ({ id, kind: 'NOTE', body: id, author: null, author_label: null, ...more })

  it('lose their label and name a source: the seeded one whatever the capitals, a new one for any other name', () => {
    const older = [
      card('mine', {}),
      card('unnamed', { author: 'AI' }),
      card('lower', { author: 'AI', author_label: 'claude' }),
      card('exact', { author: 'AI', author_label: 'Claude' }),
      card('gpt', { author: 'AI', author_label: 'CHATGPT' }),
      card('first', { author: 'AI', author_label: 'Gemini' }),
      card('second', { author: 'AI', author_label: 'gemini' }),
      card('farsi', { author: 'AI', author_label: 'هوش مصنوعی' }),
    ]
    const { cards, ai_sources } = cardsOfAnOlderBackup(older, ids(), AT)
    const upgraded = cards as { id: string; author_source_id: string | null }[]

    for (const one of upgraded) expect(one, one.id).not.toHaveProperty('author_label')
    const nameOf = (id: string): string | null => {
      const source = upgraded.find((one) => one.id === id)?.author_source_id ?? null
      return source === null ? null : (ai_sources.find((one) => one.id === source)?.name ?? '?')
    }
    expect(Object.fromEntries(upgraded.map((one) => [one.id, nameOf(one.id)]))).toEqual({
      mine: null, unnamed: null, lower: 'Claude', exact: 'Claude', gpt: 'ChatGPT', first: 'Gemini', second: 'Gemini', farsi: 'هوش مصنوعی',
    })
    expect(upgraded.find((one) => one.id === 'lower')?.author_source_id).toBe(CLAUDE)
    // Two seeded, and one each for the two names nobody seeded — named as the first card to hold it spelled it.
    expect(ai_sources.map((source) => source.name)).toEqual(['Claude', 'ChatGPT', 'Gemini', 'هوش مصنوعی'])
    expect(ai_sources.slice(2).map((source) => [source.hidden, source.created_at])).toEqual([[0, AT], [0, AT]])
    for (const source of ai_sources) expect(AiSourceSchema.safeParse(source).success, source.name).toBe(true)
    // Everything else about a card is as it was.
    expect(upgraded.map((one) => ({ ...one, author_source_id: undefined }))).toEqual(older.map((one) => ({ ...one, author_label: undefined, author_source_id: undefined })))
  })

  it('leaves a card from before 0025 — no author at all — exactly as it is, and still answers the two seeded sources', () => {
    const before0025 = [{ id: 'old', kind: 'NOTE', body: 'x' }]
    const { cards, ai_sources } = cardsOfAnOlderBackup(before0025, ids(), AT)
    expect(cards).toEqual(before0025)
    expect(ai_sources).toEqual(AI_SOURCES_BEFORE_0029)
  })

  it('hands on what is not a card for the schema to refuse, never throwing', () => {
    expect(cardsOfAnOlderBackup([null, 'x', 7], ids(), AT).cards).toEqual([null, 'x', 7])
  })
})

describe('what a backup’s two lists must satisfy', () => {
  const trade = (more: object) => ({ id: 'card', setup_id: null, checklist_answers: null, author_source_id: null, ...more })
  const messages = (...parameters: Parameters<typeof settingsIssues>): string[] => settingsIssues(...parameters).map((issue) => issue.message)
  const BLSH: Setup = { ...(SETUPS_BEFORE_0029[0] as Setup), id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', name: 'BLSH', version: '1', checklist: [{ item_id: 'a', wording: 'خرید در کف' }] }

  it('is nothing for a journal as it is written: every card names a setup and a source the file holds', () => {
    const cards = [trade({ setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 8: 'NO' } }), trade({ setup_id: 'NONE' }), trade({ setup_id: BLSH.id, checklist_answers: { a: 'YES' } }), trade({ author_source_id: CLAUDE }), trade({})]
    expect(messages([...SETUPS_BEFORE_0029, BLSH], AI_SOURCES_BEFORE_0029, cards)).toEqual([])
  })

  it('holds a backup from before 0029 — no lists at all — to the two setups every journal then had', () => {
    expect(messages(undefined, undefined, [trade({ setup_id: 'SP2L@1.0', checklist_answers: { 3: 'NO' } }), trade({ setup_id: 'NONE' })])).toEqual([])
    expect(messages(undefined, undefined, [trade({ setup_id: BLSH.id })])).toEqual(['card card names a setup that is not in this backup'])
  })

  it('refuses an answer to an item the card’s setup does not have — the rule the row schema held until 0029', () => {
    expect(messages(SETUPS_BEFORE_0029, [], [trade({ setup_id: 'NONE', checklist_answers: { 1: 'YES' } })])).toEqual(['this setup has no such checklist item'])
    expect(messages(SETUPS_BEFORE_0029, [], [trade({ setup_id: 'SP2L@1.0', checklist_answers: { 9: 'YES' } })])).toEqual(['this setup has no such checklist item'])
    expect(messages([...SETUPS_BEFORE_0029, BLSH], [], [trade({ setup_id: BLSH.id, checklist_answers: { 1: 'YES' } })])).toEqual(['this setup has no such checklist item'])
  })

  it('refuses a card naming a setup or a source the file does not hold, each naming the card', () => {
    expect(messages(SETUPS_BEFORE_0029, [], [trade({ setup_id: BLSH.id })])).toEqual(['card card names a setup that is not in this backup'])
    expect(messages(SETUPS_BEFORE_0029, [], [trade({ author_source_id: CLAUDE })])).toEqual(['card card names an AI source that is not in this backup'])
  })

  it('refuses a list that the table’s own unique rules would: an id twice, a name twice whatever its capitals, a file with no "no setup"', () => {
    expect(messages([...SETUPS_BEFORE_0029, SETUPS_BEFORE_0029[0] as Setup], [], [])).toEqual(['setup SP2L@1.0 is in this backup twice', 'two setups in this backup are both SP2L v1.0'])
    expect(messages([...SETUPS_BEFORE_0029, { ...BLSH, name: 'sp2l', version: '1.0' }], [], [])).toEqual(['two setups in this backup are both sp2l v1.0'])
    expect(messages([SETUPS_BEFORE_0029[0] as Setup], [], [])).toEqual(['this backup\'s setups do not hold "no setup", which every journal has'])
    const twin = { ...AI_SOURCES_BEFORE_0029[0], id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', name: 'CLAUDE' } as (typeof AI_SOURCES_BEFORE_0029)[number]
    expect(messages(SETUPS_BEFORE_0029, [...AI_SOURCES_BEFORE_0029, twin], [])).toEqual(['two AI sources in this backup are both named CLAUDE'])
    expect(messages(SETUPS_BEFORE_0029, [...AI_SOURCES_BEFORE_0029, AI_SOURCES_BEFORE_0029[0] as (typeof AI_SOURCES_BEFORE_0029)[number]], [])).toHaveLength(2)
  })
})
