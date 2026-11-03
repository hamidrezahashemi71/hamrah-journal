import smbSeeds from '../../../shared/lessons/seeds/smb-7-mistakes.md?raw'
import specSeeds from '../../../shared/lessons/seeds/spec-seeds.md?raw'

/**
 * **The suggested lessons, bundled** (MENTOR-1A; the owner's plan-mode ruling, 2026-11-03: one press, through the same
 * importer). The two seed files ride in the app as text and are posted as if he had picked them, so they meet every
 * rule a file of his meets — the registry's codes, the line-numbered refusal, the skip of a text already held. They
 * arrive as DRAFTs; nothing becomes ACTIVE but by his press.
 */
export const SEED_FILES: readonly { readonly name: string; readonly text: string }[] = [
  { name: 'spec-seeds.md', text: specSeeds },
  { name: 'smb-7-mistakes.md', text: smbSeeds },
]

/** How many lessons the seeds hold — counted from their `- ` lines, so the button's number is never typed by hand. */
export const SEED_COUNT = SEED_FILES.reduce((count, file) => count + file.text.split(/\r?\n/).filter((line) => /^-(?: |$)/.test(line)).length, 0)
