import { tmpdir } from 'node:os'

import { ClaudeCodeLanguageModel } from 'ai-sdk-provider-claude-code'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FakeClaudeCode } from '../../../testing/fake-claude-code.js'
import { CAPRI_INSTRUCTIONS } from './capri-agent.js'
import {
  CAPRI_CLAUDE_CODE_TOOL,
  CAPRI_MCP_SERVER,
  CAPRI_MODEL_ID,
  capriModelSettings,
  claudeCodeModel,
} from './capri-model.js'
import { createClaudeCodeTool } from './claude-code.tool.js'

// o provider confere que a pasta existe
const cwd = tmpdir()

const tools = () => ({
  claude_code: createClaudeCodeTool(
    new FakeClaudeCode([]),
    cwd,
    new AbortController().signal,
    () => {},
  ),
})

describe('capriModelSettings', () => {
  it('runs Claude Code without built-in tools, only the claude_code MCP tool, no prompts', () => {
    const mcpServers = {
      capricorn: { type: 'sdk' as const, name: 'capricorn' },
    }
    const env = { PATH: '/bin', ANTHROPIC_API_KEY: undefined }

    const settings = capriModelSettings({
      cwd,
      claudePath: '/home/ana/.local/bin/claude',
      mcpServers: mcpServers as never,
      env,
    })

    expect(CAPRI_CLAUDE_CODE_TOOL).toBe('mcp__capricorn__claude_code')
    expect(settings).toStrictEqual({
      cwd,
      pathToClaudeCodeExecutable: '/home/ana/.local/bin/claude',
      tools: [],
      allowedTools: ['mcp__capricorn__claude_code'],
      permissionMode: 'dontAsk',
      permissionPrompts: 'none',
      verbatimPrompts: true,
      settingSources: [],
      strictMcpConfig: true,
      persistSession: false,
      systemPrompt: CAPRI_INSTRUCTIONS,
      mcpServers,
      env,
    })
    expect(settings).not.toHaveProperty('allowDangerouslySkipPermissions')
  })

  it('leaves the executable to the provider when claude is not on PATH', () => {
    const settings = capriModelSettings({ cwd, mcpServers: {}, env: {} })
    expect(settings).not.toHaveProperty('pathToClaudeCodeExecutable')
  })
})

describe('claudeCodeModel', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('removes from the inherited process.env what the given env does not keep', () => {
    vi.stubEnv('ANTHROPIC_MODEL', 'opus')
    vi.stubEnv('HOME', '/home/real')
    const model = claudeCodeModel(
      { PATH: '/bin' },
      () => undefined,
    )({
      cwd,
      tools: tools(),
    })
    const env = (model as ClaudeCodeLanguageModel).settings.env
    expect(env).toHaveProperty('PATH', '/bin')
    expect(env).toHaveProperty('ANTHROPIC_MODEL', undefined)
    expect(env).toHaveProperty('HOME', undefined)
  })

  it('builds the Sonnet model of Claude Code with the MCP bridge, the installed claude and a clean env (no network)', () => {
    const env = { PATH: '/bin', HOME: '/home/ana', ANTHROPIC_API_KEY: 'sk' }
    const seen: NodeJS.ProcessEnv[] = []
    const model = claudeCodeModel(env, (from) => {
      seen.push(from)
      return '/bin/claude'
    })({ cwd, tools: tools() })

    expect(model).toBeInstanceOf(ClaudeCodeLanguageModel)
    const claude = model as ClaudeCodeLanguageModel
    expect(CAPRI_MODEL_ID).toBe('sonnet')
    expect(claude.modelId).toBe('sonnet')
    expect(claude.provider).toBe('claude-code')
    expect(seen).toEqual([env])
    expect(claude.settings).toMatchObject({
      cwd,
      pathToClaudeCodeExecutable: '/bin/claude',
      tools: [],
      allowedTools: [CAPRI_CLAUDE_CODE_TOOL],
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
    expect(claude.settings.mcpServers?.[CAPRI_MCP_SERVER]).toMatchObject({
      type: 'sdk',
      name: CAPRI_MCP_SERVER,
    })
  })

  it('falls back to the bundled binary when claude is not on PATH', () => {
    const model = claudeCodeModel({}, () => undefined)({ cwd, tools: tools() })
    expect((model as ClaudeCodeLanguageModel).settings).not.toHaveProperty(
      'pathToClaudeCodeExecutable',
    )
  })

  it('reads process.env and PATH by default', () => {
    const model = claudeCodeModel()({ cwd, tools: tools() })
    expect((model as ClaudeCodeLanguageModel).settings.env?.PATH).toBe(
      process.env.PATH,
    )
  })
})
