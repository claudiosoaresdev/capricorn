import type {
  AgentBrief,
  AgentPermissions,
  HireProposal,
  MemoryProfile,
} from '@capricorn/agents'

import type { ClaudePermission } from './claude-code.port.js'

/** Pedaço da resposta do agente, na ordem em que sai. `done` é sempre o último e vem uma vez só. */
export type BrainChunk =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; summary: string }
  /** O agente atualizou o perfil da memória (`update_profile`): o perfil inteiro, já validado. */
  | { kind: 'profile'; profile: MemoryProfile }
  /** A Capri pediu uma contratação (`propose_hire`): a proposta já validada, que vai para o Sua vez. */
  | { kind: 'approval'; proposal: HireProposal }
  | {
      kind: 'done'
      text: string
      /** Sessão do Claude Code da última chamada da tool `claude_code` nesta resposta. */
      sessionId?: string
      /** Custo estimado do Claude Code (o custo do modelo do Mastra não entra). */
      costUsd: number
      /** Tokens do modelo do Mastra somados aos do Claude Code. */
      inputTokens: number
      outputTokens: number
      /** Presente quando a resposta falhou ou foi cancelada (texto pt-BR). */
      error?: string
    }

export interface BrainHistoryMessage {
  readonly role: 'person' | 'agent'
  readonly text: string
}

/** Permissões do Claude Code numa execução: a tool do MCP local e o nível de cada ação. */
export interface ClaudeCodePermission {
  readonly session: ClaudePermission
  readonly levels: AgentPermissions
}

export interface AgentReplyInput {
  readonly agentId: string
  /** Quem responde: o cérebro monta o agente por este resumo (vem no `chat.message`). */
  readonly brief: AgentBrief
  readonly cwd: string
  readonly text: string
  readonly history: readonly BrainHistoryMessage[]
  /** `null`: o Claude Code só lê, sem perguntar nada. */
  readonly permission: ClaudeCodePermission | null
  readonly signal: AbortSignal
}

/** O "pensamento" do agente: responde a uma mensagem do chat em stream. */
export interface AgentBrainPort {
  reply(input: AgentReplyInput): AsyncIterable<BrainChunk>
}
