import {
  claudeCode,
  type ClaudeCodeSettings,
  createAiSdkMcpServer,
} from 'ai-sdk-provider-claude-code'

import { findClaudeBinary } from '../claude-code/claude-binary.js'
import { claudeEnvOverrides } from '../claude-code/claude-env.js'
import { CAPRI_INSTRUCTIONS, type CapriModel } from './capri-agent.js'
import type { ClaudeCodeTool } from './claude-code.tool.js'

/** Modelo do "pensamento" da Capri: o Sonnet do Claude Code (alias do CLI, segue a versão atual). */
export const CAPRI_MODEL_ID = 'sonnet'
/** Servidor MCP em processo que leva as tools do runner ao CLI do cérebro. */
export const CAPRI_MCP_SERVER = 'capricorn'
/** Nome com que o CLI vê a tool `claude_code` (`mcp__<servidor>__<tool>`). */
export const CAPRI_CLAUDE_CODE_TOOL = `mcp__${CAPRI_MCP_SERVER}__claude_code`

/** O que o cérebro entrega para montar o modelo de uma resposta. */
export interface CapriModelRequest {
  readonly cwd: string
  readonly tools: { readonly claude_code: ClaudeCodeTool }
}

/**
 * Configuração do Claude Code que faz o papel de modelo da Capri: sem nenhuma ferramenta embutida (`tools: []`),
 * só a `claude_code` pela ponte MCP liberada, `dontAsk` sem pedidos de permissão (o que não está liberado é
 * negado), prompts literais, sem carregar configurações do disco nem outros MCPs, e sem gravar a sessão em
 * `~/.claude/projects`, e com as instruções da Capri como system prompt (no lugar do padrão do Claude Code).
 * Nunca `allowDangerouslySkipPermissions`.
 */
export function capriModelSettings(options: {
  cwd: string
  claudePath?: string
  mcpServers: NonNullable<ClaudeCodeSettings['mcpServers']>
  env: Record<string, string | undefined>
}): ClaudeCodeSettings {
  return {
    cwd: options.cwd,
    ...(options.claudePath === undefined
      ? {}
      : { pathToClaudeCodeExecutable: options.claudePath }),
    tools: [],
    allowedTools: [CAPRI_CLAUDE_CODE_TOOL],
    permissionMode: 'dontAsk',
    permissionPrompts: 'none',
    verbatimPrompts: true,
    settingSources: [],
    strictMcpConfig: true,
    persistSession: false,
    // a persona substitui o system prompt padrão do Claude Code (o cérebro não tem ferramentas embutidas)
    systemPrompt: CAPRI_INSTRUCTIONS,
    mcpServers: options.mcpServers,
    env: options.env,
  }
}

/**
 * Fábrica do modelo da Capri: Claude Code em modo não interativo com o login do terminal, via
 * `ai-sdk-provider-claude-code`. Usa o `claude` do `PATH` (o mesmo que o `claude auth status` confere) e o
 * ambiente limpo de credenciais da Anthropic. Sem `claude` no `PATH`, o provider cai no binário que vem com o
 * Agent SDK (mas aí o runner já recusou a execução por falta de login).
 */
export const claudeCodeModel =
  (
    env: NodeJS.ProcessEnv = process.env,
    findBinary: (
      env: NodeJS.ProcessEnv,
    ) => string | undefined = findClaudeBinary,
  ) =>
  (request: CapriModelRequest): CapriModel => {
    const claudePath = findBinary(env)
    return claudeCode(
      CAPRI_MODEL_ID,
      capriModelSettings({
        cwd: request.cwd,
        ...(claudePath === undefined ? {} : { claudePath }),
        mcpServers: {
          [CAPRI_MCP_SERVER]: createAiSdkMcpServer(CAPRI_MCP_SERVER, {
            claude_code: request.tools.claude_code,
          }),
        },
        env: claudeEnvOverrides(env, process.env),
      }),
    )
  }
