import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../../../shared/source-files.ts'
import { areaOf } from './module-folders.ts'

/**
 * **C14's literals in core, found in code and never in a comment** (MOD-0, D-1055; `specs\HAMRAH_MODULES_SPEC_v0.1.md`
 * §2 "Baseline of the owner's style in code", §5 C14: "no play name, clock time, symbol, broker, prop firm or mentor as
 * a literal in core").
 *
 * Read through the TypeScript AST, as the float guard and the kind-literal guard read (D-062): identifiers, string,
 * template and regular-expression literals, and JSX text. **Comments are not in the tree**, and that is the point —
 * half of today's raw-text hits are comments explaining the style (CLAUDE.md's own rule 3 names Tehran), and a scan
 * that counted them could only be quieted by rewording correct documentation. Case is ignored: `SP2L_E1`, `sp2lStop`.
 *
 * Scanned: `.ts`/`.tsx` under `client/`, `server/`, `shared/` (`shared/source-files.ts`), in **core** only
 * (`module-folders.ts`): a module is where the style's engine lives until the style pack is cut. Tests, fixtures and
 * test support are not the product. Not scanned (scope-warden, MOD-0): migrations' SQL — its two style seeds are named
 * in `docs/history/MOD-0_BASELINE.md`.
 */
export const STYLE_LITERALS = ['sp2l', '09:30', 'xauusd', 'fenefx', 'alpari', 'blsh', 'tehran'] as const
export type StyleLiteral = (typeof STYLE_LITERALS)[number]

/** What the hit was written in. Named `token`, not `kind`: the card-kind lint rule reads any `kind` comparison as one. */
export type HitToken = 'identifier' | 'string' | 'jsx'

export interface Hit {
  readonly literal: StyleLiteral
  readonly line: number
  readonly token: HitToken
}

function tokenOf(node: ts.Node): HitToken | null {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return 'identifier'
  if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) return 'string'
  if (ts.isRegularExpressionLiteral(node)) return 'string'
  if (ts.isJsxText(node)) return 'jsx'
  return null
}

const textOf = (node: ts.Node, source: ts.SourceFile): string =>
  ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)
    ? node.text
    : node.getText(source)

/** Every hit in one file's code. Pure: the path only chooses TS or TSX. */
export function hitsIn(file: string, text: string): Hit[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const hits: Hit[] = []
  const visit = (node: ts.Node): void => {
    const token = tokenOf(node)
    if (token !== null) {
      const value = textOf(node, source).toLowerCase()
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
      for (const literal of STYLE_LITERALS) {
        for (let at = value.indexOf(literal); at !== -1; at = value.indexOf(literal, at + literal.length)) hits.push({ literal, line, token })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return hits
}

/** Product source: not a test, a fixture or test support. */
export const isProductSource = (file: string): boolean =>
  !/\.test\.tsx?$/.test(file) && !/(^|\/)(fixtures?|test-support)(\/|-)/.test(file)

export interface CoreHits {
  readonly file: string
  readonly literal: StyleLiteral
  /** One entry per hit, in order — a line holding two hits is listed twice. */
  readonly lines: readonly number[]
}

/** Every (file, literal) in core with its hits — what the baseline records and the scan compares. */
export function scanCore(): CoreHits[] {
  const out: CoreHits[] = []
  const files = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter((file) => isProductSource(file) && areaOf(file) === 'core')
  for (const file of files.sort()) {
    const hits = hitsIn(file, readFileSync(join(ROOT, file), 'utf8'))
    for (const literal of STYLE_LITERALS) {
      const lines = hits.filter((hit) => hit.literal === literal).map((hit) => hit.line)
      if (lines.length > 0) out.push({ file, literal, lines })
    }
  }
  return out
}
