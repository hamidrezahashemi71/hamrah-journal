/**
 * **SHA-256 of a text's UTF-8 bytes, lower-case hex** (SCAN-2, D-1264; FIPS 180-4) — a block's identity, worked out the same way
 * on the page and on the server. Written out because the browser's own is asynchronous and absent on a page served over plain
 * http on his network, where he opens the journal from his phone; no package is added for forty lines.
 * `sha256.test.ts` holds it to `node:crypto` over every length around a block's edge.
 */
const PRIMES: readonly number[] = firstPrimes(64)

function firstPrimes(count: number): number[] {
  const found: number[] = []
  for (let n = 2; found.length < count; n += 1) if (found.every((prime) => n % prime !== 0)) found.push(n)
  return found
}

/** The first 32 bits of a root's fraction: the standard's constants, as it defines them. */
const fraction = (root: number): number => ((root - Math.floor(root)) * 0x1_0000_0000) >>> 0
const START: readonly number[] = PRIMES.slice(0, 8).map((prime) => fraction(Math.sqrt(prime)))
const ROUND: readonly number[] = PRIMES.map((prime) => fraction(Math.cbrt(prime)))

const turn = (x: number, by: number): number => (x >>> by) | (x << (32 - by))

/** The message, a one bit, zeros, and its length in bits: whole blocks of 64 bytes. */
function padded(text: string): DataView {
  const bytes = new TextEncoder().encode(text)
  const whole = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64)
  whole.set(bytes)
  whole[bytes.length] = 0x80
  const view = new DataView(whole.buffer)
  view.setUint32(whole.length - 8, Math.floor(bytes.length / 0x2000_0000))
  view.setUint32(whole.length - 4, (bytes.length << 3) >>> 0)
  return view
}

function scheduleOf(view: DataView, offset: number): Uint32Array {
  const words = new Uint32Array(64)
  const at = (index: number): number => words[index] ?? 0
  for (let i = 0; i < 16; i += 1) words[i] = view.getUint32(offset + i * 4)
  for (let i = 16; i < 64; i += 1) {
    const near = at(i - 2)
    const far = at(i - 15)
    words[i] = at(i - 16) + (turn(far, 7) ^ turn(far, 18) ^ (far >>> 3)) + at(i - 7) + (turn(near, 17) ^ turn(near, 19) ^ (near >>> 10))
  }
  return words
}

export function sha256Hex(text: string): string {
  const view = padded(text)
  const state = Uint32Array.from(START)
  for (let offset = 0; offset < view.byteLength; offset += 64) {
    const words = scheduleOf(view, offset)
    let [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = state
    for (let i = 0; i < 64; i += 1) {
      const one = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + (ROUND[i] ?? 0) + (words[i] ?? 0)) | 0
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      h = g; g = f; f = e; e = (d + one) | 0
      d = c; c = b; b = a; a = (one + two) | 0
    }
    ;[a, b, c, d, e, f, g, h].forEach((value, index) => { state[index] = (state[index] ?? 0) + value })
  }
  return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('')
}
