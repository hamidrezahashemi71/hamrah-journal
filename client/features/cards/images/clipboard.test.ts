import { describe, expect, it } from 'vitest'

import { clipboardReader, readClipboardImages } from './clipboard.ts'

/**
 * «چسباندن تصویر» (FIELD-1A item 5, D-577): what one press reads, and when the button exists at all. The clipboard is a
 * stand-in shaped as the browser's — items with their types, each read by `getType`.
 */
const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })

function item(types: Record<string, Blob>): ClipboardItem {
  return { types: Object.keys(types), presentationStyle: 'unspecified', getType: (type: string) => Promise.resolve(types[type] ?? new Blob()) }
}
const holding = (...items: ClipboardItem[]) => ({ read: () => Promise.resolve(items) })
const refusing = (cause: Error) => ({ read: () => Promise.reject(cause) })

describe('readClipboardImages', () => {
  it('reads every image on the clipboard as a file the picker would have given', async () => {
    const read = await readClipboardImages(holding(item({ 'image/png': png, 'text/html': new Blob(['<img>']) }), item({ 'image/png': png })))
    expect(read.state).toBe('files')
    if (read.state !== 'files') return
    expect(read.files.map((file) => [file.name, file.type, file.size])).toEqual([
      ['clipboard-1.png', 'image/png', 4],
      ['clipboard-2.png', 'image/png', 4],
    ])
  })

  it('reads nothing from a clipboard holding only text', async () => {
    expect(await readClipboardImages(holding(item({ 'text/plain': new Blob(['EURUSD']) })))).toEqual({ state: 'none' })
    expect(await readClipboardImages(holding())).toEqual({ state: 'none' })
  })

  it('says the browser refused, when it did — and nothing more than "none" for any other failure', async () => {
    expect(await readClipboardImages(refusing(new DOMException('denied', 'NotAllowedError')))).toEqual({ state: 'denied' })
    expect(await readClipboardImages(refusing(new DOMException('no data', 'DataError')))).toEqual({ state: 'none' })
  })
})

describe('clipboardReader', () => {
  const read = () => Promise.resolve([])

  it('is there on a secure page whose browser can read the clipboard', () => {
    expect(clipboardReader({ isSecureContext: true, navigator: { clipboard: { read } } })).not.toBeNull()
  })

  it('is not there over plain http, or where the browser has no clipboard read — the picker stays', () => {
    expect(clipboardReader({ isSecureContext: false, navigator: { clipboard: { read } } })).toBeNull()
    expect(clipboardReader({ isSecureContext: true, navigator: { clipboard: {} } })).toBeNull()
    expect(clipboardReader({ isSecureContext: true, navigator: {} })).toBeNull()
  })
})
