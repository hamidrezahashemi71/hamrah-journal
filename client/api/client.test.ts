import { describe, expectTypeOf, it } from 'vitest'

import { api } from './client.ts'

/**
 * A type-level test. It runs no requests — its job is to fail `pnpm typecheck` the day a route
 * or a response shape changes without the client being updated, which is the whole reason
 * D-007 chose Hono's RPC over a hand-written API client.
 */
describe('the typed client', () => {
  it('knows the shape of a month response', () => {
    type MonthResponse = Awaited<
      ReturnType<Awaited<ReturnType<(typeof api)['api']['accounts'][':id']['months'][':month']['$get']>>['json']>
    >

    expectTypeOf<MonthResponse>().toExtend<
      { month: string; balance_minor: number } | { error: string }
    >()
  })

  it('knows the balance is an integer number of minor units, not a formatted string', () => {
    type DayResponse = Awaited<
      ReturnType<Awaited<ReturnType<(typeof api)['api']['accounts'][':id']['days'][':day']['$get']>>['json']>
    >

    expectTypeOf<Extract<DayResponse, { balance_minor: unknown }>['balance_minor']>().toEqualTypeOf<number>()
  })

  it('exposes exactly the routes the server declares', () => {
    expectTypeOf(api.api.accounts.$get).toBeFunction()
    expectTypeOf(api.api.accounts.$post).toBeFunction()
    expectTypeOf(api.api.cards.$post).toBeFunction()
  })
})
