import { describe, expect, it } from 'vitest'

import type { Tag } from '../../../shared/schemas/tag.ts'
import { enterRow, tagRows, type TagSection } from './tagRows.ts'

/**
 * **The tag menu's rows** (UX-13 item 1, his note #N-X4FHS; D-1153): ticked first in the order carried, then his order;
 * an archived tag only while carried; a query keeps the names that hold it, as a search compares text; Enter's row is the
 * first shown, and none while nothing is typed (data-integrity-reviewer's MAJOR 1 on the plan). That a pick closes the
 * menu, the box has the focus and the list is four rows high is `e2e/tags-and-filter.spec.ts`'s.
 */
const tag = (id: string, name: string, archived = false): Tag => ({
  id, account_id: 'a', name, colour: 'jade', emoji: null, archived_at: archived ? '2026-11-01T10:00:00+03:30' : null,
  sort_order: 0, created_at: '2026-10-01T10:00:00+03:30',
})
const TAGS = [tag('t1', 'news'), tag('t2', 'هم‌جهت روند'), tag('t3', 'خلاف روند'), tag('t4', 'old', true), tag('t5', 'London'), tag('t6', 'NY open')]
const SECTION: TagSection = { key: 'tags', heading: 'Tags', tags: TAGS }
const names = (carried: readonly string[], query = ''): string[] => tagRows([SECTION], carried, query).flatMap((one) => one.rows.map((row) => row.name))

describe('the rows', () => {
  it('his order with nothing ticked; an archived tag not offered', () => {
    expect(names([])).toEqual(['news', 'هم‌جهت روند', 'خلاف روند', 'London', 'NY open'])
  })

  it('ticked first, in the order the card carries them — an archived one too while carried, to be taken off', () => {
    expect(names(['t5', 't4', 't2'])).toEqual(['London', 'old', 'هم‌جهت روند', 'news', 'خلاف روند', 'NY open'])
  })

  it('a query keeps the names that hold it, anywhere in them — «همجهت» finds «هم‌جهت روند», capitals do not decide', () => {
    expect(names([], 'همجهت')).toEqual(['هم‌جهت روند'])
    expect(names([], 'روند')).toEqual(['هم‌جهت روند', 'خلاف روند'])
    expect(names([], 'OPEN')).toEqual(['NY open'])
    expect(names([], 'zzz')).toEqual([])
  })

  it('a carried tag the query hides is still carried — the rows are what is shown, never the set', () => {
    const shown = tagRows([SECTION], ['t1', 't5'], 'London')
    expect(shown[0]?.rows.map((row) => row.id)).toEqual(['t5'])
    expect(shown[0]?.offered, 'the five offered before the query — the archived one is not carried').toBe(5)
  })

  it('several sections — a lesson’s accounts — each filtered and ticked first on its own', () => {
    const other: TagSection = { key: 'b', heading: 'B', tags: [tag('b1', 'news'), tag('b2', 'swing')] }
    const shown = tagRows([SECTION, other], ['b2'], 'n')
    expect(shown.map((one) => one.rows.map((row) => row.id))).toEqual([['t1', 't5', 't6'], ['b2', 'b1']])
  })
})

describe('the row a plain Enter ticks', () => {
  it('none while nothing is typed — the box the menu opens with, its first row a ticked tag, takes nothing off', () => {
    expect(enterRow(tagRows([SECTION], ['t2'], ''), '')).toBeNull()
    expect(enterRow(tagRows([SECTION], ['t2'], '   '), '   ')).toBeNull()
    expect(enterRow(tagRows([SECTION], ['t2'], '‌'), '‌')).toBeNull()
  })

  it('the first row shown once something is typed — a ticked one first, as drawn', () => {
    expect(enterRow(tagRows([SECTION], [], 'روند'), 'روند')?.id).toBe('t2')
    expect(enterRow(tagRows([SECTION], ['t3'], 'روند'), 'روند')?.id).toBe('t3')
  })

  it('none when nothing matches', () => {
    expect(enterRow(tagRows([SECTION], [], 'zzz'), 'zzz')).toBeNull()
  })
})
