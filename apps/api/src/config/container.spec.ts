import { describe, expect, it, vi } from 'vitest'

import { createInMemoryAuthDeps } from '@capricorn/auth/testing'
import { InMemoryTransport } from '@capricorn/mailer'

import { testEnv } from '../testing/env.js'
import { FakeCodeExecutor } from '../testing/fakes.js'
import {
  createContainer,
  logEmailPreview,
  transportConfigOf,
} from './container.js'
import { loadConfig } from './env.js'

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
    write.mockRestore()
  })

  it('sem transporte dado cria o do ambiente (memória em teste)', async () => {
    const container = await createContainer(
      loadConfig(testEnv({ NODE_ENV: 'test' })),
    )
    expect(container.auth.authenticateAccessToken).toBeDefined()
  })
})

describe('transportConfigOf', () => {
  const base = testEnv({ NODE_ENV: 'test' })

  it('resend leva a chave', () => {
    const config = loadConfig({
      ...base,
      MAIL_TRANSPORT: 'resend',
      RESEND_API_KEY: 're_123',
      EMAIL_FROM: 'Capricorn <a@b.c>',
    })
    expect(transportConfigOf(config)).toEqual({
      kind: 'resend',
      apiKey: 're_123',
    })
  })

  it('ethereal leva as credenciais opcionais', () => {
    expect(
      transportConfigOf(
        loadConfig({
          ...base,
          MAIL_TRANSPORT: 'ethereal',
          ETHEREAL_USER: 'u',
          ETHEREAL_PASS: 'p',
        }),
      ),
    ).toEqual({ kind: 'ethereal', user: 'u', pass: 'p' })
  })

  it('memory não leva nada', () => {
    expect(transportConfigOf(loadConfig(base))).toEqual({ kind: 'memory' })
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
