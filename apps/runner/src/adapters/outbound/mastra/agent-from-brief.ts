import { Agent } from '@mastra/core/agent'

import type { AgentBrief } from '@capricorn/agents'

export type AgentLanguageModel = ConstructorParameters<typeof Agent>[0]['model']

/**
 * Agente Mastra montado pelo resumo que chega no `chat.message` (qualquer agente, a Capri inclusive). Sem tools
 * nem instruções no Mastra: o modelo é o Claude Code, que roda as próprias tools (`claude_code` e
 * `update_profile` chegam pela ponte MCP) e recebe `buildAgentInstructions(brief)` como system prompt de verdade
 * (ver `agent-model.ts`). Instruções aqui virariam texto no prompt do usuário, repetindo a persona.
 */
export const createAgentFromBrief = (options: {
  brief: AgentBrief
  model: AgentLanguageModel
}) =>
  new Agent({
    id: options.brief.agentId,
    name: options.brief.name,
    instructions: '',
    model: options.model,
  })
