import { readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The file walk the source-scanning guard tests share.
 *
 * Extracted on 11c′, when the third guard arrived — `no-float-money.test.ts` had recorded the rule
 * when it wrote the second copy: *"two copies is duplication, three is a pattern nobody owns."* Moved,
 * not reshaped. Each guard still decides for itself what to parse and what to exempt; only the part
 * that was genuinely identical lives here.
 *
 * Imported by tests alone. It uses `node:fs`, which the browser does not have, and nothing under
 * `client/` has any reason to reach for it.
 */

/** The repository root, so every path a guard reports is one a person can paste. */
export const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The three source trees. `shared/` too: a leak could land there as easily as anywhere. */
export const SCANNED_DIRECTORIES = ['client', 'server', 'shared'] as const

/**
 * `.ts` and `.tsx` only.
 *
 * Note what that leaves out without a rule having to say so: `server/db/migrations/*.sql`. A migration
 * names every kind in its `kind` CHECK, and ARCHITECTURE.md §3's recipe step 3 *requires* a fifth kind
 * to add a new one — an applied migration is frozen history and may never be edited.
 */
const SCANNED_EXTENSIONS = ['.ts', '.tsx']

/** Every source file under one of the trees, as a root-relative path with forward slashes. */
export function sourceFilesUnder(directory: string): string[] {
  return filesUnder(directory, SCANNED_EXTENSIONS)
}

/**
 * The same walk for other extensions — the logical-property guard reads `.css` (12a).
 *
 * A second function rather than a second parameter on `sourceFilesUnder`, because two guards pass that
 * one straight to `flatMap`, which hands its callback the index as the second argument.
 */
export function filesUnder(directory: string, extensions: readonly string[]): string[] {
  const found: string[] = []

  const walk = (absolute: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = join(absolute, entry.name)
      if (entry.isDirectory()) {
        walk(child)
        continue
      }
      if (extensions.some((extension) => entry.name.endsWith(extension))) {
        found.push(relative(ROOT, child).split(sep).join('/'))
      }
    }
  }

  walk(join(ROOT, directory))
  return found
}
