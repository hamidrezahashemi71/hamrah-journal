import { z } from 'zod'

import { MechanicalPlaySchema, SimPlayerSchema, type MechanicalPlay, type SimPlayer } from './sim-player.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The mechanical player's two lists, in a backup** (0055, SIM-4, D-882) — spread into `BackupShapeSchema`. Optional, as
 * every list since 0015: a file from before 0055 holds neither. Without the marker a restore would keep the twin's cards
 * and lose what makes them the player's — and they would become editable as his (scope-warden's reason to keep it).
 */
export const SIM4_BACKUP_SHAPE = {
  sim_players: z.array(SimPlayerSchema).optional(),
  mechanical_plays: z.array(MechanicalPlaySchema).optional(),
}

interface Held {
  readonly sim_players?: readonly SimPlayer[] | undefined
  readonly mechanical_plays?: readonly MechanicalPlay[] | undefined
  readonly accounts: readonly { readonly id: string; readonly account_type: string }[]
}

/**
 * **0055's two lists, judged before a restore touches anything**: a twin and the account it plays for both in the file,
 * both SIM, each twin once and each account played for once; each play once per hit, of a twin, and its #plan a card of
 * that twin in the file.
 */
export function sim4Issues(backup: Held, cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const types = new Map(backup.accounts.map((account) => [account.id, account.account_type]))
  const twins = new Set<string>()
  const played = new Set<string>()
  ;(backup.sim_players ?? []).forEach((player, index) => {
    if (twins.has(player.account_id)) issues.push({ path: ['sim_players', index, 'account_id'], message: 'one twin is in this backup twice — this backup is damaged' })
    twins.add(player.account_id)
    if (player.of_account_id !== null && played.has(player.of_account_id)) issues.push({ path: ['sim_players', index, 'of_account_id'], message: 'one account has two twins — this backup is damaged' })
    if (player.of_account_id !== null) played.add(player.of_account_id)
    const sim = [player.account_id, player.of_account_id].every((id) => id === null || types.get(id) === 'SIM')
    if (!sim) issues.push({ path: ['sim_players', index], message: 'a mechanical player names an account this backup does not hold as a SIM account' })
  })
  const hits = new Set<string>()
  ;(backup.mechanical_plays ?? []).forEach((play, index) => {
    const hit = `${play.account_id}/${String(play.signal_time)}/${play.side}`
    if (hits.has(hit)) issues.push({ path: ['mechanical_plays', index], message: `a hit of ${play.broker_day} is decided twice — this backup is damaged` })
    hits.add(hit)
    if (!twins.has(play.account_id)) issues.push({ path: ['mechanical_plays', index, 'account_id'], message: `a play of ${play.broker_day} names an account that is no twin in this backup` })
    if (play.plan_card_id !== null && cardAccounts.get(play.plan_card_id) !== play.account_id) {
      issues.push({ path: ['mechanical_plays', index, 'plan_card_id'], message: `a play of ${play.broker_day} names a plan this backup does not hold on its twin` })
    }
  })
  return issues
}
