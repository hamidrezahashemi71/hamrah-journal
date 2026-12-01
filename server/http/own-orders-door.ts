import type { Db } from '../db/connection.ts'

/**
 * **What the executor's own reader says of a plan's orders, for core to ask** (PLAN-DUP-1, D-1116) — S7's key («no-live»,
 * «resend», «plan-live», …), or null when the plan cannot be read. Core imports no module (C13): the executor's routes, where
 * they are built with its real dependencies, leave the reader here, and whoever needs it asks by the same database. Asked with
 * no executor mounted it answers null — and the one who asks refuses, for no reader is never "no order".
 */
export type OwnOrdersReader = (planId: string) => string | null

const readers = new WeakMap<Db, OwnOrdersReader>()

export function lendOwnOrders(db: Db, reader: OwnOrdersReader): void {
  readers.set(db, reader)
}

export function ownOrdersKeyOf(db: Db, planId: string): string | null {
  return readers.get(db)?.(planId) ?? null
}
