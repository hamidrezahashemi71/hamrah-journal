import type { WaitTask, WaitTaskInput } from '../../../shared/schemas/wait-task.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * «فهرست انتظار» (WAIT-1, D-785) — a journal read and write. Every answer is the whole list, so the box and the narrow
 * screen's line are drawn from what the server holds, never from a guess.
 */
type List = { tasks: WaitTask[] }
const routes = api.api['wait-tasks']

export async function readWaitTasks(signal: AbortSignal): Promise<WaitTask[]> {
  return (await unwrap<List>(await routes.$get(undefined, { init: { signal } }))).tasks
}

export async function addWaitTask(input: WaitTaskInput): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes.$post({ json: input })))).tasks
}

export async function editWaitTask(id: string, input: WaitTaskInput): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes[':id'].$put({ param: { id }, json: input })))).tasks
}

export async function readDeleteTakes(id: string): Promise<{ reminders: number }> {
  return unwrap<{ reminders: number }>(await routes[':id']['delete-counts'].$get({ param: { id } }))
}

export async function deleteWaitTask(id: string): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes[':id'].$delete({ param: { id } })))).tasks
}

export async function orderWaitTasks(ids: string[]): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes.order.$put({ json: { ids } })))).tasks
}

export async function startWaitTask(id: string, remind: boolean): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes[':id'].start.$post({ param: { id }, json: { remind } })))).tasks
}

export async function finishWaitTask(id: string): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes[':id'].done.$post({ param: { id } })))).tasks
}

export async function skipWaitTask(id: string): Promise<WaitTask[]> {
  return (await announced(unwrap<List>(await routes[':id'].skip.$post({ param: { id } })))).tasks
}
