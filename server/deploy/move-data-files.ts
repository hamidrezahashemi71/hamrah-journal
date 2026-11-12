import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { openDb } from '../db/connection.ts'
import { sleep } from './release.ts'

/**
 * **What the move does to files** (item 00, D-973) — copy, rename, compare; never a delete. Injected into `move-data.ts`
 * as one value, so the rehearsal runs these for real and a failure case swaps one of them.
 */
export interface MoveFiles {
  /** The source's WAL folded into `hamrah.db`, then `PRAGMA integrity_check` — on one connection, closed after. */
  checkpoint(dbFile: string): { readonly busy: number; readonly integrity: string }
  /** A folder renamed; retried while Windows says busy (a watcher, Explorer, the virus scanner), then thrown. */
  rename(from: string, to: string): Promise<void>
  copy(from: string, to: string): void
}

const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES'])

export function realFiles(renameMs = 10_000): MoveFiles {
  return {
    checkpoint(dbFile) {
      // The services are stopped: this is the only connection. TRUNCATE leaves a 0-byte -wal; the close removes it.
      const db = openDb(dbFile)
      try {
        const [checkpoint] = db.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[]
        const rows = db.pragma('integrity_check') as { integrity_check: string }[]
        return { busy: checkpoint?.busy ?? 1, integrity: rows.map((row) => row.integrity_check).join('; ') }
      } finally {
        db.close()
      }
    },
    async rename(from, to) {
      const end = Date.now() + renameMs
      for (;;) {
        try {
          fs.renameSync(from, to)
          return
        } catch (cause: unknown) {
          const code = (cause as NodeJS.ErrnoException).code ?? ''
          if (!BUSY.has(code) || Date.now() >= end) throw cause
          await sleep(500)
        }
      }
    },
    copy(from, to) {
      fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
    },
  }
}

/** Every file under `root`, by its path relative to it ('/'-separated), with its size. */
export function filesUnder(root: string): Map<string, number> {
  const found = new Map<string, number>()
  const walk = (folder: string): void => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) walk(full)
      else found.set(path.relative(root, full).split(path.sep).join('/'), fs.statSync(full).size)
    }
  }
  walk(root)
  return found
}

export const bytesUnder = (root: string): number => [...filesUnder(root).values()].reduce((sum, bytes) => sum + bytes, 0)

/** In 1 MiB pieces (review m5): a file over 2 GiB cannot be read whole, and a backup's media may one day hold one. */
function sha256Of(file: string): string {
  const hash = crypto.createHash('sha256')
  const piece = Buffer.alloc(1024 * 1024)
  const fd = fs.openSync(file, 'r')
  try {
    for (let read = fs.readSync(fd, piece); read > 0; read = fs.readSync(fd, piece)) hash.update(piece.subarray(0, read))
  } finally {
    fs.closeSync(fd)
  }
  return hash.digest('hex')
}

/**
 * **The copy is the source, byte for byte** — same file count and names, same size, same sha256 per file. Neither side is
 * opened as a database: an open would leave `-wal`/`-shm` beside the copy. The integrity check ran on the source (the
 * checkpoint's connection), and identical bytes carry it to the copy.
 */
export function compareTrees(source: string, copy: string): { readonly files: number; readonly bytes: number; readonly differences: readonly string[] } {
  const ours = filesUnder(source)
  const theirs = filesUnder(copy)
  const differences: string[] = []
  for (const [file, bytes] of ours) {
    const copied = theirs.get(file)
    if (copied === undefined) differences.push(`${file}: missing from the copy`)
    else if (copied !== bytes) differences.push(`${file}: ${String(bytes)} bytes, the copy ${String(copied)}`)
    else if (sha256Of(path.join(source, file)) !== sha256Of(path.join(copy, file))) differences.push(`${file}: same size, different bytes`)
  }
  for (const file of theirs.keys()) if (!ours.has(file)) differences.push(`${file}: in the copy only`)
  return { files: ours.size, bytes: [...ours.values()].reduce((sum, bytes) => sum + bytes, 0), differences }
}
