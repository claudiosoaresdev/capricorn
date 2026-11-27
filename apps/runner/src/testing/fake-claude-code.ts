import type { ClaudeEvent } from '@capricorn/agents'

import type {
  ClaudeCodePort,
  ClaudeRunRequest,
} from '../application/ports/outbound/claude-code.port.js'

/** `ClaudeCodePort` em memória: emite os eventos dados e guarda os pedidos recebidos. */
export class FakeClaudeCode implements ClaudeCodePort {
  readonly requests: ClaudeRunRequest[] = []

  constructor(
    private readonly events: readonly ClaudeEvent[],
    private readonly onRun?: (req: ClaudeRunRequest) => Promise<void>,
  ) {}

  async *run(req: ClaudeRunRequest): AsyncIterable<ClaudeEvent> {
    this.requests.push(req)
    if (this.onRun) await this.onRun(req)
    for (const event of this.events) {
      if (req.signal.aborted) return
      yield event
    }
  }
}

export const claudeResult = (
  overrides: Partial<Extract<ClaudeEvent, { kind: 'result' }>> = {},
): ClaudeEvent => ({
  kind: 'result',
  ok: true,
  text: 'O projeto usa Next.js (apps/web/package.json).',
  sessionId: 'sess-1',
  costUsd: 0.02,
  inputTokens: 100,
  outputTokens: 40,
  ...overrides,
})
