import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { formatDoc } from './format-doc.ts'
import { STATE_FIELDS } from './format-fields.ts'
import { LiveStateSchema, SCAN_SCHEMA_VERSION } from './schema.ts'

/**
 * **`FORMAT.md` says every field the state file has, and none it has not** (SCAN-1, D-1193; the plan's §4.5): its list's
 * paths are the schema's, in order — walked from LIVE, the status that carries every part. Red-proofs, against this file
 * alone: a field in the document that the schema does not have; a field added to the schema without the document.
 */
function pathsOf(schema: z.ZodType, prefix: string): string[] {
  let inner: z.ZodType = schema
  while (inner instanceof z.ZodNullable || inner instanceof z.ZodOptional) inner = inner.unwrap() as z.ZodType
  if (inner instanceof z.ZodObject) {
    return Object.entries(inner.shape as Record<string, z.ZodType>).flatMap(([key, child]) => {
      const path = prefix === '' ? key : `${prefix}.${key}`
      return [path, ...pathsOf(child, path)]
    })
  }
  if (inner instanceof z.ZodArray) return pathsOf(inner.element as z.ZodType, `${prefix}[]`)
  return []
}

describe('FORMAT.md', () => {
  it('lists every field of the state file, in the order written, and nothing else', () => {
    expect(STATE_FIELDS.map(([path]) => path)).toEqual(pathsOf(LiveStateSchema, ''))
  })

  it('says each listed field in its text, once', () => {
    const text = formatDoc()
    for (const [path] of STATE_FIELDS) expect(text.split(`\n- \`${path}\` — `).length - 1, path).toBe(1)
  })

  it('names its schema’s number, the closed-bar rule and the age rule — and no reader, product, play or threshold', () => {
    const text = formatDoc()
    expect(text).toContain(`format, schema ${String(SCAN_SCHEMA_VERSION)}`)
    expect(text).toContain('the last bar of any\nread is never in this file')
    expect(text).toContain('`written_at` is when the file was written; the file cannot tell you whether the journal is still running, so judge its age\nwith your own clock.')
    // His ruling of 2026-12-15 15:10 (BATCH 10 session 2's found 1): a folder the journal stopped writing keeps its files' last
    // header — never marked ENDED — so the document says, in one sentence, that a file is judged by its own write time (D-1196).
    expect(text).toContain('A file the journal no longer writes — in a folder it has stopped writing to, or after it closed — keeps the status it was\nlast written with: judge every file by its own `written_at`, never by its status alone.')
    // D-1225: which symbols have files, and which facts are the account's — a reader of two files must not add them up.
    expect(text).toContain('are the whole account’s, the same in every file of the login (but for\nthe seconds between their writes): count them once.')
    expect(text).toContain('An order placed in MetaTrader by hand does not make a file by itself.')
    expect(text).not.toMatch(/claude|chatgpt|\bgpt|gemini|openai|anthropic|tradingview|telegram|\bAI\b|seconds old|two minutes|2 minutes|120 s/i)
  })

  it('is LF text with a trailing newline and no BOM', () => {
    const text = formatDoc()
    expect(text.includes('\r')).toBe(false)
    expect(text.endsWith('\n')).toBe(true)
    expect(text.charCodeAt(0)).not.toBe(0xfeff)
  })
})
