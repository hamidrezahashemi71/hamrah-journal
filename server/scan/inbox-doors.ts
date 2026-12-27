import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { accountClockOf } from '../http/account-broker-day.ts'
import { getAccount } from '../repository/accounts.ts'
import { listAllPlanDoors } from '../repository/plan-door-accounts.ts'
import { fileDoorEnabledFor } from './enabled.ts'

/**
 * **The accounts the plan folder is read for, now** (SCAN-2, D-1270) — the folder door open (`fileDoorEnabledFor`), a login for a
 * block to name, and the broker's clock measured on the broker's own today, the rule the page's paste keeps. An account without
 * one is not read for: a file's day and its expiry are the broker's.
 */
export interface OpenDoor {
  readonly account: Account
  readonly login: string
  readonly brokerNow: number
  readonly today: string
}

/** The broker's now and its day for an account, or null when its clock was not measured today. */
export function brokerNowFor(db: Db, account: Account, now: Date): { readonly brokerNow: number; readonly today: string } | null {
  const clock = accountClockOf(db, account)
  if (clock.state !== 'stored') return null
  const brokerNow = brokerNowUnix(now, clock.offset_minutes)
  const today = brokerDayOfUnix(brokerNow)
  return today === clock.measured_day ? { brokerNow, today } : null
}

/** Whether any account's folder switch is on at all — asked before the disk is touched. */
export const anyFileSwitch = (db: Db): boolean => listAllPlanDoors(db).some((row) => row.files === 1)

export function openDoors(db: Db, folder: string | null, now: Date): readonly OpenDoor[] {
  return listAllPlanDoors(db).flatMap((row) => {
    const account = fileDoorEnabledFor(db, row.account_id, folder) ? getAccount(db, row.account_id) : null
    const at = account === null ? null : brokerNowFor(db, account, now)
    return account === null || at === null || account.mt5_account_number === null ? [] : [{ account, login: String(account.mt5_account_number), ...at }]
  })
}
