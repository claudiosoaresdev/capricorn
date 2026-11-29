import { describe, expect, it, vi } from 'vitest'

import { createInMemoryAuthDeps } from '@capricorn/auth/testing'
import { defineAbilityForPerson } from '@capricorn/authz'
import { PrismaClient } from '@capricorn/database'
import { loadApiConfig as loadConfig } from '@capricorn/env/api'
import { InMemoryTransport } from '@capricorn/mailer'

import { testEnv } from '../testing/env.js'
import { createInMemoryAgentRepositories } from '../testing/in-memory-agent-repositories.js'
import {
  createContainer,
  errorLog,
  logEmailFailure,
  logEmailPreview,
} from './container.js'

/** Variável à parte: inline, o tipo esperado (`AuthDeps`) bagunça a inferência dos overrides. */
function inMemoryAuthDeps() {
  const deps = createInMemoryAuthDeps()
  return deps
}

describe('createContainer', () => {
  it('liga os casos de uso dos agentes aos repositórios recebidos', async () => {
    const agents = createInMemoryAgentRepositories()
    const container = await createContainer(loadConfig(testEnv()), {
      authDeps: inMemoryAuthDeps(),
      agents,
    })

    const ability = defineAbilityForPerson({
      kind: 'person',
      userId: 'u1',
      companyId: 'c1',
      role: 'owner',
      projectIds: [],
    })
    const created = await container.agents.createProject.execute({
      ability,
      userId: 'u1',
      membershipId: 'm1',
      companyId: 'c1',
      name: 'Site',
    })

    expect(agents.data.projects.get(created.id)?.name).toBe('Site')
    expect(container.agents.runHub.isOnline('nada')).toBe(false)
    expect(container.agents.registerRunner).toBeDefined()
    expect(container.agents.recordRunnerEvent).toBeDefined()
    // o varredor dos planos roda sobre os mesmos repositórios: sem plano ativo, nada a fazer
    await expect(
      container.agents.advancePlans.execute(),
    ).resolves.toBeUndefined()
    // e as menções do feed: sem menção pendente, nada a despachar
    await expect(
      container.agents.dispatchMentions.execute(),
    ).resolves.toBeUndefined()
    expect(
      await container.agents.getMyRunner.execute({
        ability,
        userId: 'u1',
        companyId: 'c1',
      }),
    ).toBeNull()
  })

  it('o sorteio da contratação usa o gerador recebido', async () => {
    const container = await createContainer(loadConfig(testEnv()), {
      authDeps: inMemoryAuthDeps(),
      agents: createInMemoryAgentRepositories(),
      random: () => 0,
    })
    const ability = defineAbilityForPerson({
      kind: 'person',
      userId: 'u1',
      companyId: 'c1',
      role: 'admin',
      projectIds: [],
    })

    const drawn = await container.agents.drawHire.execute({
      ability,
      companyId: 'c1',
      roleId: 'technology.qa',
    })

    expect(drawn).toMatchObject({ name: 'Iara', iconFace: 1, iconScheme: 'a' })
  })

  it('casos de uso de auth usam as dependências recebidas', async () => {
    const authDeps = createInMemoryAuthDeps()
    const container = await createContainer(loadConfig(testEnv()), {
      authDeps,
    })
    await container.auth.signUp.execute({
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: 'senha-bem-comprida',
    })
    expect(await authDeps.users.findByEmail('ana@exemplo.com')).toBeTruthy()
    expect(container.memberships).toBe(authDeps.memberships)
    expect(container.sessions).toBe(authDeps.sessions)
  })

  it('sem authDeps monta Prisma, cripto real e o mailer com o transporte dado', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const transport = new InMemoryTransport()
    const container = await createContainer(
      loadConfig(testEnv({ NODE_ENV: 'test' })),
      { mailTransport: transport },
    )
    const tokens = container.auth
    expect(tokens.login).toBeDefined()
    expect(container.memberships).toBeDefined()
    expect(container.agents.createProject).toBeDefined()
    expect(container.agents.listProjects).toBeDefined()
    write.mockRestore()
  })

  it('close desconecta o Prisma que o container criou', async () => {
    const disconnect = vi.spyOn(PrismaClient.prototype, '$disconnect')
    const container = await createContainer(
      loadConfig(testEnv({ NODE_ENV: 'test' })),
    )
    await container.close()
    expect(disconnect).toHaveBeenCalledOnce()
    disconnect.mockRestore()
  })

  it('close com authDeps e agents dados não mexe no Prisma', async () => {
    const disconnect = vi.spyOn(PrismaClient.prototype, '$disconnect')
    const container = await createContainer(loadConfig(testEnv()), {
      authDeps: inMemoryAuthDeps(),
      agents: createInMemoryAgentRepositories(),
    })
    await container.close()
    expect(disconnect).not.toHaveBeenCalled()
    disconnect.mockRestore()
  })

  it('sem transporte dado cria o do ambiente (memória em teste)', async () => {
    const container = await createContainer(
      loadConfig(testEnv({ NODE_ENV: 'test' })),
    )
    expect(container.auth.authenticateAccessToken).toBeDefined()
  })
})

describe('logEmailPreview', () => {
  it('escreve a previewUrl quando existe e nada quando não', () => {
    const lines: string[] = []
    const log = logEmailPreview((line) => lines.push(line))
    log({
      template: 'invite',
      id: '1',
      previewUrl: 'https://ethereal.email/m/1',
    })
    log({ template: 'invite', id: '2' })
    expect(lines).toEqual(['[mail] invite: https://ethereal.email/m/1\n'])
  })
})

describe('logEmailFailure', () => {
  it('escreve o método e a mensagem do erro, sem o destinatário', () => {
    const write = vi.fn()
    logEmailFailure(write)('sendLoginCode', new Error('provedor fora do ar'))
    logEmailFailure(write)('sendPasswordReset', 'sem Error')
    expect(write.mock.calls).toEqual([
      ['[mail] falha em sendLoginCode: provedor fora do ar\n'],
      ['[mail] falha em sendPasswordReset: sem Error\n'],
    ])
  })
})

describe('errorLog', () => {
  it('escreve a mensagem e a do erro numa linha', () => {
    const write = vi.fn()
    errorLog(write).error('plano p1: falhou', new Error('runner caiu'))
    errorLog(write).error('plano p2: falhou', 'sem Error')
    expect(write.mock.calls).toEqual([
      ['[api] plano p1: falhou: runner caiu\n'],
      ['[api] plano p2: falhou: sem Error\n'],
    ])
  })
})
