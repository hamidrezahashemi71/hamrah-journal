import { describe, expect, it } from 'vitest'

import { CardImageSchema } from './card-image.ts'

const validRow = {
  id: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b',
  card_id: '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b',
  file_path: '2026/09/0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b.png',
  thumb_path: '2026/09/0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b.webp',
  original_name: 'Screenshot 2026-09-09 233000.png',
  mime_type: 'image/png',
  byte_size: 482_113,
  width: 1920,
  height: 1080,
  sort_index: 0,
  created_at: '2026-09-09T23:30:00+03:30',
}

describe('CardImageSchema', () => {
  it('accepts a well-formed row', () => {
    expect(CardImageSchema.safeParse(validRow).success).toBe(true)
  })

  it('accepts the nullable columns as null', () => {
    const sparse = { ...validRow, thumb_path: null, original_name: null, width: null, height: null }
    expect(CardImageSchema.safeParse(sparse).success).toBe(true)
  })

  it.each([
    { field: 'mime_type', value: 'application/pdf', why: 'non-image attachments are out of scope (SPEC.md §2)' },
    { field: 'byte_size', value: 0, why: 'a zero-byte image is a failed write' },
    { field: 'byte_size', value: 1.5, why: 'bytes are whole' },
    { field: 'file_path', value: '', why: 'a row pointing at nothing is a broken image' },
    { field: 'file_path', value: '../../etc/passwd', why: 'a stored path never escapes the media root' },
    { field: 'file_path', value: 'C:/Windows/system32/x.png', why: 'stored paths are relative to data/media/' },
    { field: 'sort_index', value: -1, why: 'sort indexes start at zero' },
  ])('rejects $field = $value — $why', ({ field, value }) => {
    expect(CardImageSchema.safeParse({ ...validRow, [field]: value }).success).toBe(false)
  })
})
