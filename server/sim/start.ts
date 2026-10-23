import type { Db } from '../db/connection.ts'
import { countAccountsOfType, countAccountsOtherThan } from '../repository/accounts.ts'
import { InstanceRefused, instanceOf, simRefusals, type Instance } from './instance.ts'

/**
 * **The start's two instance checks, for `main.ts`** (SIM-1, D-734, D-737) — each prints its refusal in plain sentences
 * and exits 1, the shape every refused start has here (D-294, D-295), so `main.ts` gains a call and not a block.
 */
const SIM_CLOCK_MARK = Symbol.for('hamrah.sim-clock')

const refuse = (lines: readonly string[]): never => {
  console.error(lines.join('\n'))
  process.exit(1)
}

/**
 * Which journal this process is, before the port is claimed or the database opened. A SIM journal that could reach
 * his real one (`simRefusals`), or that was started without its clock — so it would file the played day under today —
 * does not start.
 */
export function startingInstance(env: NodeJS.ProcessEnv, port: number, dataRoot: string): Instance {
  let instance: Instance
  try {
    instance = instanceOf(env)
  } catch (cause: unknown) {
    if (!(cause instanceof InstanceRefused)) throw cause
    return refuse([`hamrah refused to start: ${cause.message}`])
  }
  if (instance === 'WORK') return instance
  const problems = simRefusals(env, port, dataRoot)
  if (!(SIM_CLOCK_MARK in globalThis)) {
    problems.push('it was started without its clock (node --import ./server/sim/sim-time.ts), so it would file the played day under today — start it with pnpm sim')
  }
  if (problems.length > 0) refuse(['hamrah SIM refused to start:', ...problems.map((problem) => `  - ${problem}`)])
  return instance
}

/**
 * **Neither journal starts on the other's accounts** (SIM-D7, D-737) — checked after the migration, so the type exists.
 * His journal refuses a SIM account: it can only have come from a copied database, and his real statistics must never
 * hold a simulated R. The simulator refuses any other: a data root holding his accounts is his journal reached by
 * mistake — another checkout's `data/`, which `simRefusals` cannot know is his (data-integrity-reviewer, SIM-1).
 */
export function refuseOtherInstanceAccounts(db: Db, instance: Instance): void {
  const foreign = instance === 'WORK' ? countAccountsOfType(db, 'SIM') : countAccountsOtherThan(db, 'SIM')
  if (foreign === 0) return
  db.close()
  refuse(instance === 'WORK'
    ? [
      `hamrah refused to start: this journal holds ${String(foreign)} simulator (SIM) account(s), and his real journal never does (SIM-D7).`,
      'A SIM account lives only in the simulator\'s own data root — this database was copied from it, or into it. Restore his latest backup from before it into a fresh data root.',
    ]
    : [
      `hamrah SIM refused to start: its data root holds ${String(foreign)} account(s) of his own journal, and the simulator keeps only SIM accounts (SIM-D2).`,
      'This is his journal, not the simulator\'s — point HAMRAH_DATA_ROOT at the simulator\'s own folder (pnpm sim does).',
    ])
}
