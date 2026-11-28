import {
  claudeCode,
  type ClaudeCodeSettings,
  createAiSdkMcpServer,
} from 'ai-sdk-provider-claude-code'

import {
  type AgentBrief,
  buildAgentInstructions,
  CLAUDE_MCP_TOOL_TIMEOUT_MS,
  cliAliasFor,
} from '@capricorn/agents'

import { findClaudeBinary } from '../claude-code/claude-binary.js'
import { claudeEnvOverrides } from '../claude-code/claude-env.js'
import type { AgentLanguageModel } from './agent-from-brief.js'
import type { ClaudeCodeTool } from './claude-code.tool.js'
import type { ProposeHireTool } from './propose-hire.tool.js'
import type { UpdateProfileTool } from './update-profile.tool.js'

/** Servidor MCP em processo que leva as tools do runner ao CLI do cérebro. */
export const AGENT_MCP_SERVER = 'capricorn'
/** Nome com que o CLI vê a tool `claude_code` (`mcp__<servidor>__<tool>`). */
export const AGENT_CLAUDE_CODE_TOOL = `mcp__${AGENT_MCP_SERVER}__claude_code`
/** Nome com que o CLI vê a tool `update_profile`. */
export const AGENT_UPDATE_PROFILE_TOOL = `mcp__${AGENT_MCP_SERVER}__update_profile`
/** Nome com que o CLI vê a tool `propose_hire` (só a Capri a recebe). */
export const AGENT_PROPOSE_HIRE_TOOL = `mcp__${AGENT_MCP_SERVER}__propose_hire`

/** O que o cérebro entrega para montar o modelo de uma resposta. */
export interface AgentModelRequest {
  readonly cwd: string
  readonly brief: AgentBrief
  readonly tools: {
    readonly claude_code: ClaudeCodeTool
    readonly update_profile: UpdateProfileTool
    /** Só para agente que pode contratar (`brief.hiring`). */
    readonly propose_hire?: ProposeHireTool
  }
}

/**
 * Configuração do Claude Code que faz o papel de modelo do agente: sem nenhuma ferramenta embutida (`tools: []`),
 * só a `claude_code` e a `update_profile` (e a `propose_hire`, para quem pode contratar) pela ponte MCP liberadas, `dontAsk` sem pedidos de permissão (o que não
 * está liberado é negado), prompts literais, sem carregar configurações do disco nem outros MCPs, sem gravar a
 * sessão em `~/.claude/projects`, e com as instruções do agente como system prompt (no lugar do padrão do Claude
 * Code). Nunca `allowDangerouslySkipPermissions`.
 */
export function agentModelSettings(options: {
  cwd: string
  claudePath?: string
  mcpServers: NonNullable<ClaudeCodeSettings['mcpServers']>
  env: Record<string, string | undefined>
  systemPrompt: string
  /** Libera a `propose_hire` (só o agente que pode contratar). */
  canProposeHire: boolean
}): ClaudeCodeSettings {
  return {
    cwd: options.cwd,
    ...(options.claudePath === undefined
      ? {}
      : { pathToClaudeCodeExecutable: options.claudePath }),
    tools: [],
    allowedTools: [
      AGENT_CLAUDE_CODE_TOOL,
      AGENT_UPDATE_PROFILE_TOOL,
      ...(options.canProposeHire ? [AGENT_PROPOSE_HIRE_TOOL] : []),
    ],
    permissionMode: 'dontAsk',
    permissionPrompts: 'none',
    verbatimPrompts: true,
    settingSources: [],
    strictMcpConfig: true,
    persistSession: false,
    // a persona substitui o system prompt padrão do Claude Code (o cérebro não tem ferramentas embutidas)
    systemPrompt: options.systemPrompt,
    mcpServers: options.mcpServers,
    env: options.env,
  }
}

/**
 * Fábrica do modelo do agente: Claude Code em modo não interativo com o login do terminal, via
 * `ai-sdk-provider-claude-code`, no alias do CLI do `brief.modelId` (o "pensamento") e com
 * `buildAgentInstructions(brief)` como system prompt. Usa o `claude` do `PATH` (o mesmo que o
 * `claude auth status` confere) e o ambiente limpo de credenciais da Anthropic, com `MCP_TOOL_TIMEOUT` alto
 * para a `claude_code` poder esperar a Sua vez. Sem `claude` no `PATH`, o
 * provider cai no binário que vem com o Agent SDK (mas aí o runner já recusou a execução por falta de login).
 */
export const agentModel =
  (
    env: NodeJS.ProcessEnv = process.env,
    findBinary: (
      env: NodeJS.ProcessEnv,
    ) => string | undefined = findClaudeBinary,
  ) =>
  (request: AgentModelRequest): AgentLanguageModel => {
    const claudePath = findBinary(env)
    const proposeHire =
      request.brief.hiring === undefined
        ? undefined
        : request.tools.propose_hire
    return claudeCode(
      cliAliasFor(request.brief.modelId),
      agentModelSettings({
        cwd: request.cwd,
        ...(claudePath === undefined ? {} : { claudePath }),
        mcpServers: {
          [AGENT_MCP_SERVER]: createAiSdkMcpServer(AGENT_MCP_SERVER, {
            claude_code: request.tools.claude_code,
            update_profile: request.tools.update_profile,
            ...(proposeHire === undefined ? {} : { propose_hire: proposeHire }),
          }),
        },
        env: {
          ...claudeEnvOverrides(env, process.env),
          // a chamada da `claude_code` pode esperar a Sua vez (25 h); sem isto o CLI corta em 60 s
          MCP_TOOL_TIMEOUT: String(CLAUDE_MCP_TOOL_TIMEOUT_MS),
        },
        systemPrompt: buildAgentInstructions(request.brief),
        canProposeHire: proposeHire !== undefined,
      }),
    )
  }
