import type { MiddlewareHandler } from 'hono'

import { accountTypesFor, type JournalInstance } from '../../shared/sim/instance.ts'

/**
 * **An account is written only with a type its journal takes** (SIM-D2, D-737): SIM only in the simulator's, and only
 * SIM there. After the body's validator, before the write — refused by name with the types allowed, a 409 the form
 * says, never a row stored and refused later. A body that names no type (an edit of something else) passes.
 */
export function accountTypeAllowed(instance: JournalInstance): MiddlewareHandler {
  return async (c, next) => {
    const body: unknown = await c.req.json()
    const type = typeof body === 'object' && body !== null && 'account_type' in body ? body.account_type : undefined
    const allowed = accountTypesFor(instance)
    if (type !== undefined && !(typeof type === 'string' && allowed.includes(type))) {
      return c.json({ refused: 'account-type', allowed } as const, 409)
    }
    await next()
    return undefined
  }
}
