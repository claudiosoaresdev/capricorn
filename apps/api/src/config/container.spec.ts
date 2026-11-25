import { describe, expect, it, vi } from 'vitest'

import { createInMemoryAuthDeps } from '@capricorn/auth/testing'
import { PrismaClient } from '@capricorn/database'
import { loadApiConfig as loadConfig } from '@capricorn/env/api'
import { InMemoryTransport } from '@capricorn/mailer'

import { testEnv } from '../testing/env.js'
import { FakeCodeExecutor } from '../testing/fakes.js'
import {
  createContainer,
  logEmailFailure,
  logEmailPreview,
} from './container.js'

/** Variável à parte: inline, o tipo esperado (`AuthDeps`) bagunça a inferência dos overrides. */
function inMemoryAuthDeps() {
  const deps = createInMemoryAuthDeps()
  return deps
}

describe('createContainer', () => {
  it('liga os adapters padrão e notifica pelo log', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const container = await createContainer(loadConfig(testEnv()), {
      executor: new FakeCodeExecutor(),
      authDeps: inMemoryAuthDeps(),
    })

    const task = await container.delegateCodeTask.execute({
      prompt: 'x',
      allowedTools: ['Read'],
    })
    const reply = await container.handleMessage.execute({ text: 'oi' })

    expect(task.status).toBe('completed')
    expect(reply).toBe('Recebi: oi')
    expect(write).toHaveBeenCalledWith(expect.stringContaining('[notify]'))
    write.mockRestore()
  })

  it('cria o executor real do Claude Code quando não há override', async () => {
    const container = await createContainer(
      loadConfig(testEnv({ CLAUDE_BIN: 'meu-claude' })),
      { authDeps: inMemoryAuthDeps() },
    )
    expect(container.approveAction).toBeDefined()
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
    expect(container.users).toBe(authDeps.users)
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
    expect(container.users).toBeDefined()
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

  it('close com authDeps dados não mexe no Prisma', async () => {
    const disconnect = vi.spyOn(PrismaClient.prototype, '$disconnect')
    const container = await createContainer(loadConfig(testEnv()), {
      authDeps: inMemoryAuthDeps(),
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
