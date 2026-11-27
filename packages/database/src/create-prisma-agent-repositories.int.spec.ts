import { afterAll, describe, expect, it } from 'vitest'

import { createPrismaAgentRepositories } from './create-prisma-agent-repositories.ts'
import { createTestPrisma } from './testing/test-database.ts'

const prisma = createTestPrisma()
afterAll(() => prisma.$disconnect())

describe('createPrismaAgentRepositories', () => {
  it('exposes every agent repository', () => {
    expect(Object.keys(createPrismaAgentRepositories(prisma)).sort()).toEqual([
      'chatMessages',
      'chats',
      'cloudCommands',
      'projectRunners',
      'projects',
      'runEvents',
      'runners',
      'runs',
    ])
  })
})
