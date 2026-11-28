import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PROJECT_PERMISSIONS,
  folderInspectionSchema,
  linkResultSchema,
  nextPermissionLevel,
  pickResultSchema,
  projectPermissionsSchema,
  RUNNER_PICK_TTL_MS,
  RUNNER_REQUEST_POLL_MS,
  RUNNER_REQUEST_TTL_MS,
  runnerRequestTtlMs,
} from './projects'

const inspection = {
  path: '/Users/ana/www/capricorn',
  name: 'capricorn',
  readable: true,
  git: { branch: 'main', remote: 'git@github.com:x/y.git', changed: 2 },
  stack: ['typescript', 'nestjs'],
  monorepo: { tool: 'turbo', packages: 8 },
  commands: ['npm test'],
  rules: ['AGENTS.md'],
  featureDocs: true,
  secrets: ['.env'],
  existingProjectId: null,
}

describe('runnerRequestTtlMs', () => {
  it('gives pick 5 minutes and the others 30 seconds', () => {
    expect(RUNNER_PICK_TTL_MS).toBe(300_000)
    expect(RUNNER_REQUEST_TTL_MS).toBe(30_000)
    expect(RUNNER_REQUEST_POLL_MS).toBe(1_000)
    expect(runnerRequestTtlMs('pick')).toBe(300_000)
    expect(runnerRequestTtlMs('inspect')).toBe(30_000)
    expect(runnerRequestTtlMs('link')).toBe(30_000)
  })
})

describe('folderInspectionSchema', () => {
  it('accepts a full example', () => {
    expect(folderInspectionSchema.safeParse(inspection).success).toBe(true)
  })

  it('accepts null git, monorepo and existingProjectId', () => {
    const result = folderInspectionSchema.safeParse({
      ...inspection,
      git: null,
      monorepo: null,
      existingProjectId: 'p1',
    })
    expect(result.success).toBe(true)
  })

  it('rejects more than 8 commands', () => {
    const commands = Array.from({ length: 9 }, (_, i) => `c${i}`)
    expect(
      folderInspectionSchema.safeParse({ ...inspection, commands }).success,
    ).toBe(false)
  })
})

describe('pick and link results', () => {
  it('parses the pick result with and without a path', () => {
    expect(pickResultSchema.parse({ path: '/a' })).toEqual({ path: '/a' })
    expect(pickResultSchema.parse({ path: null })).toEqual({ path: null })
  })

  it('parses an empty link result', () => {
    expect(linkResultSchema.parse({})).toEqual({})
  })
})

describe('project permissions', () => {
  it('accepts the defaults and rejects an unknown level', () => {
    expect(projectPermissionsSchema.parse(DEFAULT_PROJECT_PERMISSIONS)).toEqual(
      DEFAULT_PROJECT_PERMISSIONS,
    )
    const bad = {
      ...DEFAULT_PROJECT_PERMISSIONS,
      RECRUIT: { ...DEFAULT_PROJECT_PERMISSIONS.RECRUIT, READ: 'maybe' },
    }
    expect(projectPermissionsSchema.safeParse(bad).success).toBe(false)
  })

  it('follows the Paper defaults', () => {
    expect(DEFAULT_PROJECT_PERMISSIONS.RECRUIT).toEqual({
      READ: 'allow',
      EDIT: 'deny',
      RUN_COMMAND: 'deny',
      PUSH: 'deny',
    })
    expect(DEFAULT_PROJECT_PERMISSIONS.OPERATOR.RUN_COMMAND).toBe('ask')
    expect(DEFAULT_PROJECT_PERMISSIONS.SPECIALIST.PUSH).toBe('ask')
    for (const rank of ['ELITE', 'LEGEND'] as const) {
      expect(Object.values(DEFAULT_PROJECT_PERMISSIONS[rank])).toEqual([
        'allow',
        'allow',
        'allow',
        'allow',
      ])
    }
  })
})

describe('nextPermissionLevel', () => {
  it('cycles allow, ask, deny', () => {
    expect(nextPermissionLevel('allow')).toBe('ask')
    expect(nextPermissionLevel('ask')).toBe('deny')
    expect(nextPermissionLevel('deny')).toBe('allow')
  })
})
