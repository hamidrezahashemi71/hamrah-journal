import fs from 'node:fs'
import zlib from 'node:zlib'

/**
 * **Did this test's page fail to load because the machine's network went away?** — read from the test's own
 * Playwright trace (VERIFY-RETRY widening, owner's ruling 2026-10-23 on D-692; D-694).
 *
 * This machine's usual network symptom is not a navigation error: Chromium loads the document, a module script
 * fails with `net::ERR_NETWORK_CHANGED`, the page stays blank, and the test fails on a `toBeVisible`. The error
 * Playwright reports is then an assertion, and only the trace says why. Two records count, and nothing else:
 *
 *   - a `resource-snapshot` in a `*.network` file whose `_resourceType` is a page-load one (the document, a script,
 *     a stylesheet) and whose `response._failureText` is one of the two codes — a failed `fetch` of the API is not
 *     a page that failed to load, and stays FLAKY;
 *   - an `after` event in a `*.trace` file whose `error.message` names a navigation (`goto`, `reload`, …) and one
 *     of the two codes.
 *
 * **Fails closed.** A missing file, a zip it cannot read (zip64, an unknown compression, a truncated directory)
 * or a line that is not JSON is no evidence: the caller keeps the failure FLAKY.
 */
const CODES = /net::ERR_(NETWORK_CHANGED|INTERNET_DISCONNECTED)\b/
const PAGE_LOAD_TYPES = new Set(['document', 'script', 'stylesheet'])
const NAVIGATION = /\b(goto|reload|goBack|goForward|waitForURL|waitForNavigation)\b/

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const STORED = 0
const DEFLATED = 8
const ZIP64_MARK = 0xffffffff

/** Every `*.trace` and `*.network` entry of a zip, inflated; null when the zip cannot be read as a plain zip. */
export function traceEntries(zip: Buffer): Map<string, string> | null {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (eocd < 0 || eocd + 22 > zip.length || zip.readUInt32LE(eocd) !== EOCD) return null
  const count = zip.readUInt16LE(eocd + 10)
  let at = zip.readUInt32LE(eocd + 16)
  if (at === ZIP64_MARK || count === 0xffff) return null
  const entries = new Map<string, string>()
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== CENTRAL) return null
    const method = zip.readUInt16LE(at + 10)
    const compressed = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const skip = nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength)
    at += 46 + skip
    if (!name.endsWith('.trace') && !name.endsWith('.network')) continue
    if (compressed === ZIP64_MARK || local === ZIP64_MARK) return null
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== LOCAL) return null
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(start, start + compressed)
    if (data.length !== compressed) return null
    if (method === STORED) entries.set(name, data.toString('utf8'))
    else if (method === DEFLATED) entries.set(name, zlib.inflateRawSync(data).toString('utf8'))
    else return null
  }
  return entries
}

interface TraceLine {
  readonly type?: unknown
  readonly error?: { readonly message?: unknown }
  readonly snapshot?: { readonly _resourceType?: unknown; readonly request?: { readonly url?: unknown }; readonly response?: { readonly _failureText?: unknown } }
}

function evidenceOf(line: TraceLine): string | null {
  if (line.type === 'resource-snapshot') {
    const failure = line.snapshot?.response?._failureText
    const type = line.snapshot?._resourceType
    if (typeof failure !== 'string' || typeof type !== 'string' || !PAGE_LOAD_TYPES.has(type)) return null
    const code = CODES.exec(failure)
    return code === null ? null : `${code[0]} loading the ${type}`
  }
  if (line.type === 'after' && typeof line.error?.message === 'string') {
    const code = CODES.exec(line.error.message)
    return code !== null && NAVIGATION.test(line.error.message) ? `${code[0]} on a navigation` : null
  }
  return null
}

/** The page-load network failure a trace records, worded for the summary — or null: no evidence. */
export function pageLoadNetworkFailure(zip: Buffer): string | null {
  let entries: Map<string, string> | null
  try {
    entries = traceEntries(zip)
  } catch {
    return null
  }
  if (entries === null) return null
  for (const text of entries.values()) {
    for (const raw of text.split('\n')) {
      if (raw.trim() === '') continue
      let line: TraceLine
      try {
        line = JSON.parse(raw) as TraceLine
      } catch {
        return null
      }
      const evidence = evidenceOf(line)
      if (evidence !== null) return evidence
    }
  }
  return null
}

/** The reader `verify` hands the classifier: a trace file's path in, its evidence out, any IO failure = none. */
export function traceEvidenceAt(file: string): string | null {
  try {
    return pageLoadNetworkFailure(fs.readFileSync(file))
  } catch {
    return null
  }
}
