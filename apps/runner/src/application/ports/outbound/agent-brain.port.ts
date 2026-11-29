import type {
  AgentBrief,
  AgentPermissions,
  AgentPostKind,
  AgentTool,
  HireProposal,
  MemoryProfile,
  PlanProposal,
  SubtaskAssignment,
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
  /** A Capri propôs um plano (`propose_plan`), já validado: vira `plan.proposed`. */
  | { kind: 'plan'; proposal: PlanProposal }
  /** O agente postou no feed (`feed_post`), já validado: vira `feed.post`. */
  | {
      kind: 'feed'
      post: { kind: AgentPostKind; text: string; targetSquadId: string | null }
    }
  /** O líder distribuiu a tarefa (`assign_subtasks`), já validado: vira `task.subtasks`. */
  | { kind: 'subtasks'; subtasks: SubtaskAssignment[] }
  /** Quem revisa fechou a etapa (`complete_task`), já validado: vira `task.complete`. */
  | { kind: 'completion'; outcome: 'done' | 'rework'; note: string }
  | {
      kind: 'done'
      text: string
      /**
       * Sessão do Claude Code da última chamada da tool `claude_code` nesta resposta (já no `init`: uma execução
       * cancelada no meio ainda devolve a sessão).
       */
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
  /**
   * Pasta do projeto do usuário. Na worktree do plano é diferente do `cwd`: a leitura do `.env`
   * dela também é negada, pelo caminho absoluto.
   */
  readonly projectPath?: string
  readonly text: string
  readonly history: readonly BrainHistoryMessage[]
  /** `null`: o Claude Code só lê, sem perguntar nada. */
  readonly permission: ClaudeCodePermission | null
  readonly signal: AbortSignal
  /** Tools de plano e do feed desta execução (o chat manda `['propose_plan']` só com `brief.planning`). */
  readonly tools: readonly AgentTool[]
  /** Quem pode receber subtarefa no `assign_subtasks` (o `squadMembers` do `task.assign`). */
  readonly squadMembers: readonly { agentId: string; name: string }[]
  /** Squads que o `propose_plan` aceita (os de `brief.planning`). */
  readonly squads: readonly { id: string }[]
  /** Sessão do Claude Code a retomar (`--resume`) na primeira `claude_code`; `null`: sessão nova. */
  readonly resumeSessionId: string | null
}

/** O "pensamento" do agente: responde a uma mensagem do chat em stream. */
export interface AgentBrainPort {
  reply(input: AgentReplyInput): AsyncIterable<BrainChunk>
}
