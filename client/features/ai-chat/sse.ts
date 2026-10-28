import type { AiStreamEvent } from '../../../shared/ai/wire.ts'

/**
 * **The answer's server-sent events, read as they arrive** (AI-1A). Pure: chunks in, whole events out — a chunk may end
 * in the middle of an event, and the rest arrives with the next. Only `data:` lines are read; each event is one line
 * of JSON (`server/http/ai-routes.ts`).
 */
export function createSseReader(): { push: (chunk: string) => AiStreamEvent[] } {
  let buffer = ''
  return {
    push(chunk) {
      buffer += chunk.replace(/\r\n/g, '\n')
      const events: AiStreamEvent[] = []
      let end = buffer.indexOf('\n\n')
      while (end !== -1) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const data = block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n')
        if (data !== '') events.push(JSON.parse(data) as AiStreamEvent)
        end = buffer.indexOf('\n\n')
      }
      return events
    },
  }
}
