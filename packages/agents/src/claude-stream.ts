export type ClaudeEvent =
  | { kind: 'init'; sessionId: string; model: string }
  | { kind: 'text-delta'; text: string }
  | { kind: 'tool-use'; id: string; name: string; input: unknown }
  | { kind: 'tool-result'; toolUseId: string; isError: boolean }
  | {
      kind: 'result'
      ok: boolean
      text: string
      sessionId: string
      costUsd: number
      inputTokens: number
      outputTokens: number
    }

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback

const num = (value: unknown): number => (typeof value === 'number' ? value : 0)

const contentBlocks = (message: unknown): Json[] => {
  if (!isObject(message) || !Array.isArray(message.content)) return []
  return message.content.filter(isObject)
}

const mapStreamEvent = (raw: Json): ClaudeEvent[] => {
  const { event } = raw
  if (!isObject(event) || event.type !== 'content_block_delta') return []
  const { delta } = event
  if (
    isObject(delta) &&
    delta.type === 'text_delta' &&
    typeof delta.text === 'string'
  ) {
    return [{ kind: 'text-delta', text: delta.text }]
  }
  return []
}

const mapAssistant = (raw: Json): ClaudeEvent[] =>
  contentBlocks(raw.message).flatMap((block): ClaudeEvent[] =>
    block.type === 'tool_use' &&
    typeof block.id === 'string' &&
    typeof block.name === 'string'
      ? [
          {
            kind: 'tool-use',
            id: block.id,
            name: block.name,
            input: block.input,
          },
        ]
      : [],
  )

const mapUser = (raw: Json): ClaudeEvent[] =>
  contentBlocks(raw.message).flatMap((block): ClaudeEvent[] =>
    block.type === 'tool_result' && typeof block.tool_use_id === 'string'
      ? [
          {
            kind: 'tool-result',
            toolUseId: block.tool_use_id,
            isError: block.is_error === true,
          },
        ]
      : [],
  )

const mapResult = (raw: Json): ClaudeEvent[] => {
  const usage = isObject(raw.usage) ? raw.usage : {}
  return [
    {
      kind: 'result',
      ok: raw.subtype === 'success' && raw.is_error !== true,
      text: str(raw.result),
      sessionId: str(raw.session_id),
      costUsd: num(raw.total_cost_usd),
      inputTokens: num(usage.input_tokens),
      outputTokens: num(usage.output_tokens),
    },
  ]
}

const mapLine = (line: string): ClaudeEvent[] => {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return []
  }
  if (!isObject(raw)) return []
  switch (raw.type) {
    case 'system':
      return raw.subtype === 'init' &&
        typeof raw.session_id === 'string' &&
        typeof raw.model === 'string'
        ? [{ kind: 'init', sessionId: raw.session_id, model: raw.model }]
        : []
    case 'stream_event':
      return mapStreamEvent(raw)
    case 'assistant':
      return mapAssistant(raw)
    case 'user':
      return mapUser(raw)
    case 'result':
      return mapResult(raw)
    default:
      return []
  }
}

/**
 * Converte o stdout do `claude -p --output-format stream-json` em eventos.
 * Guarda o resto sem `\n` entre chunks; linhas inválidas são ignoradas.
 */
export function createClaudeStreamParser(): {
  push(chunk: string): ClaudeEvent[]
  end(): ClaudeEvent[]
} {
  let buffer = ''
  const parseLine = (line: string) => {
    const trimmed = line.trim()
    return trimmed === '' ? [] : mapLine(trimmed)
  }
  return {
    push(chunk) {
      buffer += chunk
      const cut = buffer.lastIndexOf('\n')
      if (cut === -1) return []
      const complete = buffer.slice(0, cut)
      buffer = buffer.slice(cut + 1)
      return complete.split('\n').flatMap(parseLine)
    },
    end() {
      const rest = buffer
      buffer = ''
      return parseLine(rest)
    },
  }
}
