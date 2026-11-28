import { describe, expect, it } from 'vitest'

import {
  actionForTool,
  agentPermissionsSchema,
  APPROVAL_EXPIRED_MESSAGE,
  CLAUDE_MCP_TOOL_TIMEOUT_MS,
  FLOW_ACTIONS,
  PERMISSION_DENIED_MESSAGE,
  permissionRequestSchema,
  RUNNER_GONE_MESSAGE,
} from './permissions.ts'

describe('actionForTool', () => {
  it.each(['Read', 'Grep', 'Glob', 'LS'])('maps %s to READ', (tool) => {
    expect(actionForTool(tool, {})).toBe('READ')
  })

  it.each(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])(
    'maps %s to EDIT',
    (tool) => {
      expect(actionForTool(tool, {})).toBe('EDIT')
    },
  )

  it.each([
    ['npm test', 'RUN_COMMAND'],
    ['  git push origin x', 'PUSH'],
    ['npm test && git push', 'PUSH'],
    ['git push; echo ok', 'PUSH'],
    ['false || git push', 'PUSH'],
    ['echo x | git push', 'PUSH'],
    ['gh pr merge 3', 'MERGE'],
    ['git merge main', 'MERGE'],
    ['git push && gh pr merge 3', 'MERGE'],
    ['git merge a; git push', 'MERGE'],
    ['git status', 'RUN_COMMAND'],
    ['git pushy', 'RUN_COMMAND'],
    ['git  push', 'PUSH'],
    ['git\tpush', 'PUSH'],
    ['echo a\ngit push', 'PUSH'],
    ['sleep 1 & git push', 'PUSH'],
    ['make |& git push', 'PUSH'],
    ['(git push)', 'PUSH'],
    ['{ git push; }', 'PUSH'],
    ['echo $(git push)', 'PUSH'],
    ['echo `git push`', 'PUSH'],
    ['if true; then git push; fi', 'PUSH'],
    ['! git push', 'PUSH'],
    ['FOO=1 git push', 'PUSH'],
    ['env git push', 'PUSH'],
    ['sudo git push', 'PUSH'],
    ['time git push', 'PUSH'],
    ['command git push', 'PUSH'],
    ['/usr/bin/git push', 'PUSH'],
    ['git -C x push', 'PUSH'],
    ['git -c a=b push', 'PUSH'],
    ['bash -c "git push"', 'PUSH'],
    ['echo x | xargs git push', 'PUSH'],
    ['git log --grep push', 'PUSH'],
    ['git  merge x', 'MERGE'],
    ['gh  pr merge 1', 'MERGE'],
    ['gh -R o/r pr merge 1', 'MERGE'],
    ['gh pr view 1', 'RUN_COMMAND'],
  ])('maps Bash %j to %s', (command, action) => {
    expect(actionForTool('Bash', { command })).toBe(action)
  })

  it('treats Bash without a usable command as RUN_COMMAND', () => {
    expect(actionForTool('Bash', {})).toBe('RUN_COMMAND')
    expect(actionForTool('Bash', null)).toBe('RUN_COMMAND')
    expect(actionForTool('Bash', { command: 3 })).toBe('RUN_COMMAND')
  })

  it('refuses unknown tools with null', () => {
    expect(actionForTool('WebFetch', {})).toBeNull()
    expect(actionForTool('mcp__x__y', {})).toBeNull()
  })
})

describe('agentPermissionsSchema', () => {
  const full = {
    READ: 'allow',
    EDIT: 'ask',
    RUN_COMMAND: 'ask',
    PUSH: 'deny',
    MERGE: 'deny',
  }

  it('accepts the five actions', () => {
    expect(agentPermissionsSchema.safeParse(full).success).toBe(true)
    expect(FLOW_ACTIONS).toEqual([
      'READ',
      'EDIT',
      'RUN_COMMAND',
      'PUSH',
      'MERGE',
    ])
  })

  it('refuses a missing action or an invalid level', () => {
    const { MERGE: _omit, ...partial } = full
    expect(agentPermissionsSchema.safeParse(partial).success).toBe(false)
    expect(
      agentPermissionsSchema.safeParse({ ...full, READ: 'maybe' }).success,
    ).toBe(false)
  })
})

describe('permissionRequestSchema', () => {
  const ok = {
    requestKey: '6f1c2a52-8c1e-4f6e-9d57-3f0a2b1c4d5e',
    action: 'EDIT',
    toolName: 'Edit',
    command: null,
    path: 'src/a.ts',
  }

  it('accepts a valid request and refuses a bad key or action', () => {
    expect(permissionRequestSchema.safeParse(ok).success).toBe(true)
    expect(
      permissionRequestSchema.safeParse({ ...ok, requestKey: 'x' }).success,
    ).toBe(false)
    expect(
      permissionRequestSchema.safeParse({ ...ok, action: 'HIRE' }).success,
    ).toBe(false)
  })
})

describe('constants', () => {
  it('exposes the messages and the timeout', () => {
    expect(PERMISSION_DENIED_MESSAGE).toBe('Sem permissão neste projeto.')
    expect(APPROVAL_EXPIRED_MESSAGE).toBe('O pedido expirou.')
    expect(RUNNER_GONE_MESSAGE).toBe(
      'O computador desligou enquanto esperava a Sua vez.',
    )
    expect(CLAUDE_MCP_TOOL_TIMEOUT_MS).toBe(90_000_000)
  })
})
