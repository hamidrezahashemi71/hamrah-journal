import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { pageLoadNetworkFailure, traceEvidenceAt } from './trace-evidence.ts'

/**
 * **A trace says the page never loaded — or it says nothing** (D-694). The two `fixtures/` zips are real Playwright
 * traces (1.62, `snapshots: true`, no screenshots), produced once by a page whose module script was aborted with
 * `internetdisconnected` (the blank page) and by the same page with the script served (the near miss). The rest are
 * hand-made zips, so each rule has a firing case and a near miss.
 */
const fixture = (name: string): string => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))

/** A plain zip holding the given files — stored or deflated — as Playwright's own writer lays one out. */
function zipOf(files: Record<string, string>, method: 0 | 8 = 8): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8')
    const data = method === 8 ? zlib.deflateRawSync(raw) : raw
    const nameBytes = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, data)
    centrals.push(central, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

const failed = (type: string, failure: string): string =>
  JSON.stringify({ type: 'resource-snapshot', snapshot: { _resourceType: type, request: { url: 'http://127.0.0.1:5173/src/main.tsx' }, response: { status: -1, _failureText: failure } } })

describe('a real trace', () => {
  it('of the blank page names the module script that never loaded', () => {
    expect(traceEvidenceAt(fixture('trace-internet-disconnected.zip'))).toBe('net::ERR_INTERNET_DISCONNECTED loading the script')
  })

  it('of the same page with its script served holds no evidence', () => {
    expect(traceEvidenceAt(fixture('trace-assertion-only.zip'))).toBeNull()
  })

  it('that is not there is no evidence', () => {
    expect(traceEvidenceAt(fixture('no-such-trace.zip'))).toBeNull()
  })
})

describe('what counts as the page failing to load', () => {
  it('the document or a script, with this machine’s usual code — stored or deflated', () => {
    expect(pageLoadNetworkFailure(zipOf({ '0-trace.network': failed('document', 'net::ERR_NETWORK_CHANGED') }))).toBe('net::ERR_NETWORK_CHANGED loading the document')
    expect(pageLoadNetworkFailure(zipOf({ '0-trace.network': failed('script', 'net::ERR_NETWORK_CHANGED') }, 0))).toBe('net::ERR_NETWORK_CHANGED loading the script')
  })

  it('a navigation whose own error carries the code', () => {
    const after = JSON.stringify({ type: 'after', callId: 'call@9', error: { message: 'page.goto: net::ERR_NETWORK_CHANGED at http://127.0.0.1:5173/' } })
    expect(pageLoadNetworkFailure(zipOf({ 'test.trace': after }))).toBe('net::ERR_NETWORK_CHANGED on a navigation')
  })

  it('not a failed fetch of the API, not another code, not a non-navigation error', () => {
    expect(pageLoadNetworkFailure(zipOf({ '0-trace.network': failed('fetch', 'net::ERR_NETWORK_CHANGED') }))).toBeNull()
    expect(pageLoadNetworkFailure(zipOf({ '0-trace.network': failed('script', 'net::ERR_CONNECTION_REFUSED') }))).toBeNull()
    const click = JSON.stringify({ type: 'after', error: { message: 'locator.click: net::ERR_NETWORK_CHANGED' } })
    expect(pageLoadNetworkFailure(zipOf({ 'test.trace': click }))).toBeNull()
  })

  it('not a matching line in a file that is neither a trace nor a network log', () => {
    expect(pageLoadNetworkFailure(zipOf({ 'resources/page.html': failed('document', 'net::ERR_NETWORK_CHANGED') }))).toBeNull()
  })
})

describe('fails closed', () => {
  it('on bytes that are not a zip, a truncated zip, an unknown compression or a line that is not JSON', () => {
    const good = zipOf({ '0-trace.network': failed('document', 'net::ERR_NETWORK_CHANGED') })
    expect(pageLoadNetworkFailure(Buffer.from('not a zip at all'))).toBeNull()
    expect(pageLoadNetworkFailure(good.subarray(0, good.length - 30))).toBeNull()
    const unknownMethod = Buffer.from(good)
    unknownMethod.writeUInt16LE(14, 8)
    unknownMethod.writeUInt16LE(14, unknownMethod.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10)
    expect(pageLoadNetworkFailure(unknownMethod)).toBeNull()
    expect(pageLoadNetworkFailure(zipOf({ '0-trace.network': `{not json\n${failed('document', 'net::ERR_NETWORK_CHANGED')}` }))).toBeNull()
  })

  it('on a zip64 directory', () => {
    const zip64 = Buffer.from(zipOf({ '0-trace.network': failed('document', 'net::ERR_NETWORK_CHANGED') }))
    zip64.writeUInt32LE(0xffffffff, zip64.length - 6)
    expect(pageLoadNetworkFailure(zip64)).toBeNull()
  })

  it('the fixtures are small enough to live in the repository', () => {
    for (const name of ['trace-internet-disconnected.zip', 'trace-assertion-only.zip']) expect(fs.statSync(fixture(name)).size).toBeLessThan(16_384)
  })
})
