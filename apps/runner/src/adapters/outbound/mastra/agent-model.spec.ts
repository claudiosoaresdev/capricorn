import { tmpdir } from 'node:os'

import { ClaudeCodeLanguageModel } from 'ai-sdk-provider-claude-code'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildAgentInstructions } from '@capricorn/agents'

import { CAPRI_BRIEF } from '../../../testing/agent-brief.js'
import { FakeClaudeCode } from '../../../testing/fake-claude-code.js'
import {
  AGENT_CLAUDE_CODE_TOOL,
  AGENT_MCP_SERVER,
  AGENT_UPDATE_PROFILE_TOOL,
  agentModel,
  agentModelSettings,
} from './agent-model.js'
import { createClaudeCodeTool } from './claude-code.tool.js'
import { createUpdateProfileTool } from './update-profile.tool.js'

// o provider confere que a pasta existe
const cwd = tmpdir()

const tools = () => ({
  claude_code: createClaudeCodeTool(
    new FakeClaudeCode([]),
    cwd,
    'sonnet',
    new AbortController().signal,
    () => {},
  ),
  update_profile: createUpdateProfileTool(() => {}),
})

const request = (brief = CAPRI_BRIEF) => ({ cwd, brief, tools: tools() })

describe('agentModelSettings', () => {
  it('agentModelSettings allows only the two capricorn MCP tools and never skips permissions', () => {
    const mcpServers = {
      capricorn: { type: 'sdk' as const, name: 'capricorn' },
    }
    const env = { PATH: '/bin', ANTHROPIC_API_KEY: undefined }

    const settings = agentModelSettings({
      cwd,
      claudePath: '/home/ana/.local/bin/claude',
      mcpServers: mcpServers as never,
      env,
      systemPrompt: 'Você é a Iara.',
    })

    expect(AGENT_CLAUDE_CODE_TOOL).toBe('mcp__capricorn__claude_code')
    expect(AGENT_UPDATE_PROFILE_TOOL).toBe('mcp__capricorn__update_profile')
    expect(settings).toStrictEqual({
      cwd,
      pathToClaudeCodeExecutable: '/home/ana/.local/bin/claude',
      tools: [],
      allowedTools: [
        'mcp__capricorn__claude_code',
        'mcp__capricorn__update_profile',
      ],
      permissionMode: 'dontAsk',
      permissionPrompts: 'none',
      verbatimPrompts: true,
      settingSources: [],
      strictMcpConfig: true,
      persistSession: false,
      systemPrompt: 'Você é a Iara.',
      mcpServers,
      env,
    })
    expect(settings).not.toHaveProperty('allowDangerouslySkipPermissions')
  })

  it('leaves the executable to the provider when claude is not on PATH', () => {
    const settings = agentModelSettings({
      cwd,
      mcpServers: {},
      env: {},
      systemPrompt: '',
    })
    expect(settings).not.toHaveProperty('pathToClaudeCodeExecutable')
  })
})

describe('agentModel', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('removes from the inherited process.env what the given env does not keep', () => {
    vi.stubEnv('ANTHROPIC_MODEL', 'opus')
    vi.stubEnv('HOME', '/home/real')
    const model = agentModel({ PATH: '/bin' }, () => undefined)(request())
    const env = (model as ClaudeCodeLanguageModel).settings.env
    expect(env).toHaveProperty('PATH', '/bin')
    expect(env).toHaveProperty('ANTHROPIC_MODEL', undefined)
    expect(env).toHaveProperty('HOME', undefined)
  })

  it('agentModel uses haiku alias for haiku-5.5 and brief instructions as system prompt', () => {
    const brief = {
      ...CAPRI_BRIEF,
      name: 'Iara',
      roleId: 'technology.frontend-dev',
      roleTitle: 'Dev Front-end',
      sector: 'technology' as const,
      rank: 'recruit' as const,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
    }
    const model = agentModel(
      { PATH: '/bin' },
      () => '/bin/claude',
    )(request(brief))
    const claude = model as ClaudeCodeLanguageModel
    expect(claude.modelId).toBe('haiku')
    expect(claude.settings.systemPrompt).toBe(buildAgentInstructions(brief))
    expect(claude.settings.systemPrompt).toContain('Iara')
  })

  it('builds the Claude Code model of the brief with the MCP bridge, the installed claude and a clean env (no network)', () => {
    const env = { PATH: '/bin', HOME: '/home/ana', ANTHROPIC_API_KEY: 'sk' }
    const seen: NodeJS.ProcessEnv[] = []
    const model = agentModel(env, (from) => {
      seen.push(from)
      return '/bin/claude'
    })(request())

    expect(model).toBeInstanceOf(ClaudeCodeLanguageModel)
    const claude = model as ClaudeCodeLanguageModel
    expect(claude.modelId).toBe('sonnet')
    expect(claude.provider).toBe('claude-code')
    expect(seen).toEqual([env])
    expect(claude.settings).toMatchObject({
      cwd,
      pathToClaudeCodeExecutable: '/bin/claude',
      tools: [],
      allowedTools: [AGENT_CLAUDE_CODE_TOOL, AGENT_UPDATE_PROFILE_TOOL],
      permissionMode: 'dontAsk',
    })
    expect(claude.settings.env).toMatchObject({
      PATH: '/bin',
      HOME: '/home/ana',
    })
    expect(claude.settings.env).toHaveProperty('ANTHROPIC_API_KEY', undefined)
    expect(claude.settings.env).toHaveProperty(
      'CLAUDE_CODE_OAUTH_TOKEN',
      undefined,
    )
    expect(claude.settings.mcpServers?.[AGENT_MCP_SERVER]).toMatchObject({
      type: 'sdk',
      name: AGENT_MCP_SERVER,
    })
  })

  it('falls back to the bundled binary when claude is not on PATH', () => {
    const model = agentModel({}, () => undefined)(request())
    expect((model as ClaudeCodeLanguageModel).settings).not.toHaveProperty(
      'pathToClaudeCodeExecutable',
    )
  })

  it('reads process.env and PATH by default', () => {
    const model = agentModel()(request())
    expect((model as ClaudeCodeLanguageModel).settings.env?.PATH).toBe(
      process.env.PATH,
    )
  })
})
