import { readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'

import { describe, expect, it } from 'vitest'

import { filesUnder, ROOT } from '../../shared/source-files.ts'

/**
 * **No text «ویرایش» / «حذف» button is left in the app** (UX-6A item 4c, D-813). Every row's edit and delete is the
 * shared `IconButton` — named by `aria-label`, shown as a pencil or a trash — so it fits the fixed action slots.
 *
 * Which words count is read from the Farsi locales, not listed here: every key whose Farsi is exactly «ویرایش» or «حذف»,
 * in the locales **the file itself imports** — `edit` is «ویرایش پاسخ‌ها» in the day review and «ویرایش» on a card, so a
 * key's name alone says nothing. A `<Button>` whose children print one of those keys is a text edit/delete, and red.
 * The one exception is the confirmation's own `variant="danger"` press inside a delete dialog («حذف» there is the
 * answer to a question, not a row's action) — unchanged by the brief.
 */
const EDIT_DELETE = /^\s*(\w+): '(?:ویرایش|حذف)',/gm

export function editDeleteKeys(localeSources: readonly string[]): Set<string> {
  return new Set(localeSources.flatMap((source) => [...source.matchAll(EDIT_DELETE)].map((match) => match[1] ?? '')))
}

/** Each `<Button …>…</Button>` that prints one of `keys` and is not a dialog's danger press: `file:line`. */
export function textActions(file: string, source: string, keys: ReadonlySet<string>): string[] {
  const found: string[] = []
  for (const match of source.matchAll(/<Button\b([^>]*)>([\s\S]*?)<\/Button>/g)) {
    const [whole, attributes = '', children = ''] = match
    if (/variant="danger"/.test(attributes)) continue
    const printed = [...children.matchAll(/\.(\w+)\s*\}/g)].map((key) => key[1] ?? '')
    if (printed.some((key) => keys.has(key))) {
      const line = source.slice(0, match.index).split('\n').length
      found.push(`${file}:${String(line)} ${whole.slice(0, 80)}`)
    }
  }
  return found
}

describe('the matcher', () => {
  const keys = editDeleteKeys(["const fa = {\n  edit: 'ویرایش',\n  delete: 'حذف',\n  archive: 'بایگانی',\n}"])

  it('takes its words from the locales', () => {
    expect([...keys].sort()).toEqual(['delete', 'edit'])
  })

  it('finds the text buttons the app had before UX-6A, on one line or several', () => {
    const before = [
      '<Button size="sm" variant="ghost" onClick={onEdit} data-card-edit>',
      '  {words.edit}',
      '</Button>',
      '<Button size="sm" variant="ghost" onClick={() => void askDelete(task)}>{words.delete}</Button>',
    ].join('\n')
    expect(textActions('x.tsx', before, keys)).toHaveLength(2)
  })

  it('passes an icon, another action, and a delete dialog’s danger press', () => {
    const after = [
      '<IconButton icon="edit" label={words.edit} onClick={onEdit} />',
      '<Button variant="ghost" size="sm">{words.archive}</Button>',
      '<Button variant="danger" onClick={remove}>{state.busy ? common.delete.deleting : words.delete}</Button>',
    ].join('\n')
    expect(textActions('x.tsx', after, keys)).toEqual([])
  })
})

/** The Farsi locales a `.tsx` file imports (`…/locale/index.ts` → its `fa.ts`), as root-relative paths. */
export function importedLocales(file: string, source: string): string[] {
  return [...source.matchAll(/from '(\.[^']*\/locale)\/index\.ts'/g)].map((match) => posix.join(dirname(file), match[1] ?? '', 'fa.ts'))
}

describe('the app', () => {
  const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8')
  const files = filesUnder('client', ['.tsx'])
  const keysOf = (file: string, source: string): Set<string> => editDeleteKeys(importedLocales(file, source).map(read))

  it('finds the words where they are: the card actions read «ویرایش» and «حذف» from the cards locale', () => {
    const file = 'client/features/cards/CardActions.tsx'
    expect([...keysOf(file, read(file))].sort()).toEqual(['delete', 'edit'])
  })

  it('has no text edit or delete button left', () => {
    expect(files.flatMap((file) => { const source = read(file); return textActions(file, source, keysOf(file, source)) })).toEqual([])
  })
})
