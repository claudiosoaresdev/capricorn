import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  KeyName,
  KeyVaultPort,
} from '../../../application/ports/outbound/key-vault.port.js'
import type { RunnerConfig } from '../../../domain/runner-config.js'
import { ApiError } from '../../outbound/cloud/api-session.adapter.js'
import { type CliDeps, type CliSession, runCli, USAGE } from './commands.js'
import type { Prompter } from './prompt.js'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'runner-cli-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const setup = (
  options: {
    answers?: string[]
    session?: Partial<CliSession>
    config?: RunnerConfig
  } = {},
) => {
  const answers = [...(options.answers ?? [])]
  const asked: { question: string; secret: boolean }[] = []
  let closed = 0
  const prompter: Prompter = {
    ask: (question) => {
      asked.push({ question, secret: false })
      return Promise.resolve(answers.shift() ?? '')
    },
    askSecret: (question) => {
      asked.push({ question, secret: true })
      return Promise.resolve(answers.shift() ?? '')
    },
    close: () => void closed++,
  }
  let config: RunnerConfig = options.config ?? {
    apiUrl: 'http://api.test',
    runnerId: 'runner-1',
    projects: [],
  }
  const keys = new Map<KeyName, string>()
  const vault: KeyVaultPort = {
    get: (name) => Promise.resolve(keys.get(name)),
    set: (name, value) => {
      keys.set(name, value)
      return Promise.resolve()
    },
  }
  const session: CliSession = {
    requestLoginCode: vi.fn(() => Promise.resolve()),
    verifyLoginCode: vi.fn(() => Promise.resolve({ status: 'done' as const })),
    loginWithPassword: vi.fn(() =>
      Promise.resolve({ status: 'done' as const }),
    ),
    verifyTwoFactor: vi.fn(() => Promise.resolve()),
    request: vi.fn(() =>
      Promise.resolve({ status: 201, body: { id: 'proj-1', name: 'Site' } }),
    ),
    ...options.session,
  }
  const out: string[] = []
  const err: string[] = []
  const startRunner = vi.fn(() => Promise.resolve())
  const sessionFor = vi.fn(() => session)
  const deps: CliDeps = {
    config: {
      load: () => Promise.resolve(config),
      save: (next) => {
        config = next
        return Promise.resolve()
      },
    },
    keys: vault,
    session: sessionFor,
    prompter: () => prompter,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    startRunner,
    cwd: () => dir,
  }
  return {
    run: (...argv: string[]) => runCli(argv, deps),
    asked,
    keys,
    session,
    sessionFor,
    out,
    err,
    startRunner,
    config: () => config,
    closed: () => closed,
  }
}

describe('runCli', () => {
  it('prints the usage for --help and for no command; unknown commands fail', async () => {
    const cli = setup()
    expect(await cli.run('--help')).toBe(0)
    expect(await cli.run()).toBe(0)
    expect(cli.out).toEqual([USAGE, USAGE])
    expect(await cli.run('voar')).toBe(1)
    expect(await cli.run('keys', 'set', 'openai')).toBe(1)
    expect(await cli.run('projects', 'listar')).toBe(1)
    expect(await cli.run('--nada')).toBe(1)
    expect(cli.err).toHaveLength(4)
    expect(cli.err[0]).toContain('Comando desconhecido')
  })

  it('logs in with e-mail and a hidden password by default', async () => {
    const cli = setup({ answers: [' ana@x.com ', 'senha-forte-1'] })

    expect(await cli.run('login')).toBe(0)

    expect(cli.session.loginWithPassword).toHaveBeenCalledWith(
      'ana@x.com',
      'senha-forte-1',
    )
    expect(cli.session.requestLoginCode).not.toHaveBeenCalled()
    expect(cli.session.verifyTwoFactor).not.toHaveBeenCalled()
    expect(cli.asked).toEqual([
      { question: 'E-mail: ', secret: false },
      { question: 'Senha: ', secret: true },
    ])
    expect(cli.out).toEqual(['Pronto: o runner entrou na sua conta.'])
    expect(cli.closed()).toBe(1)
  })

  it('asks for the second step after the password when the account has it', async () => {
    const cli = setup({
      answers: ['ana@x.com', 'senha-forte-1', '654321'],
      session: {
        loginWithPassword: vi.fn(() =>
          Promise.resolve({ status: 'mfa' as const, challengeToken: 'ch-2' }),
        ),
      },
    })

    expect(await cli.run('login')).toBe(0)
    expect(cli.session.verifyTwoFactor).toHaveBeenCalledWith('ch-2', '654321')
  })

  it('reports password login errors in pt-BR without echoing the password', async () => {
    const cli = setup({
      answers: ['ana@x.com', 'senha-errada'],
      session: {
        loginWithPassword: vi.fn(() =>
          Promise.reject(
            new ApiError(
              401,
              'invalid_credentials',
              'E-mail ou senha inválidos.',
            ),
          ),
        ),
      },
    })
    expect(await cli.run('login')).toBe(1)
    expect(cli.err).toEqual(['E-mail ou senha inválidos.'])
    expect(cli.out.join('\n')).not.toContain('senha-errada')
    expect(cli.closed()).toBe(1)
  })

  it('logs in with the e-mail code when --code is given', async () => {
    const cli = setup({ answers: [' ana@x.com ', '123456'] })

    expect(await cli.run('login', '--code')).toBe(0)
    expect(cli.session.loginWithPassword).not.toHaveBeenCalled()

    expect(cli.sessionFor).toHaveBeenCalledWith('http://api.test')
    expect(cli.session.requestLoginCode).toHaveBeenCalledWith('ana@x.com')
    expect(cli.session.verifyLoginCode).toHaveBeenCalledWith(
      'ana@x.com',
      '123456',
    )
    expect(cli.session.verifyTwoFactor).not.toHaveBeenCalled()
    expect(cli.asked.map((a) => a.question)).toEqual([
      'E-mail: ',
      'Código enviado para o seu e-mail: ',
    ])
    expect(cli.out.at(-1)).toBe('Pronto: o runner entrou na sua conta.')
    expect(cli.closed()).toBe(1)
  })

  it('asks for the second step when the account has it', async () => {
    const cli = setup({
      answers: ['ana@x.com', '123456', '654321'],
      session: {
        verifyLoginCode: vi.fn(() =>
          Promise.resolve({ status: 'mfa' as const, challengeToken: 'ch-1' }),
        ),
      },
    })

    expect(await cli.run('login', '--code')).toBe(0)
    expect(cli.session.verifyTwoFactor).toHaveBeenCalledWith('ch-1', '654321')
    expect(cli.asked[2]?.question).toBe(
      'Código do app autenticador (ou de recuperação): ',
    )
  })

  it('reports API errors in pt-BR and exits 1', async () => {
    const cli = setup({
      answers: ['ana@x.com', '000000'],
      session: {
        verifyLoginCode: vi.fn(() =>
          Promise.reject(
            new ApiError(401, 'invalid_code', 'Código inválido ou expirado.'),
          ),
        ),
      },
    })
    expect(await cli.run('login', '--code')).toBe(1)
    expect(cli.err).toEqual(['Código inválido ou expirado.'])
    expect(cli.closed()).toBe(1)
  })

  it('has no Anthropic key command: the brain uses the Claude Code terminal login', async () => {
    const cli = setup({ answers: ['sk-ant-123'] })
    expect(USAGE).not.toMatch(/anthropic/i)
    expect(await cli.run('keys', 'set', 'anthropic')).toBe(1)
    expect(cli.err[0]).toMatch(/^Comando desconhecido: keys set anthropic/)
    expect(cli.asked).toEqual([])
    expect(cli.keys.size).toBe(0)
  })

  it('adds a project: creates it in the API and saves the absolute path', async () => {
    const cli = setup({
      config: {
        apiUrl: 'http://api.test',
        runnerId: 'runner-1',
        projects: [{ projectId: 'velho', companyId: 'c0', path: dir }],
      },
    })

    expect(
      await cli.run(
        'projects',
        'add',
        '.',
        '--company',
        'c1',
        '--name',
        'Site',
      ),
    ).toBe(0)

    expect(cli.session.request).toHaveBeenCalledWith(
      'POST',
      '/companies/c1/projects',
      { name: 'Site' },
    )
    // a mesma pasta não fica duas vezes: o projeto novo substitui o antigo
    expect(cli.config().projects).toEqual([
      { projectId: 'proj-1', companyId: 'c1', path: dir },
    ])
    expect(cli.out).toEqual([`Projeto "Site" ligado a ${dir}.`])
  })

  it('refuses to add a project with missing flags, a missing folder or an odd API answer', async () => {
    const cli = setup()
    expect(await cli.run('projects', 'add', '.', '--company', 'c1')).toBe(1)
    expect(
      await cli.run('projects', 'add', '--company', 'c1', '--name', 'x'),
    ).toBe(1)
    expect(
      await cli.run(
        'projects',
        'add',
        'nao-existe',
        '--company',
        'c1',
        '--name',
        'x',
      ),
    ).toBe(1)
    expect(cli.session.request).not.toHaveBeenCalled()
    expect(cli.err[0]).toContain('projects add <pasta> --company')
    expect(cli.err[2]).toBe(
      `A pasta do projeto não existe: ${join(dir, 'nao-existe')}`,
    )

    const odd = setup({
      session: {
        request: vi.fn(() => Promise.resolve({ status: 200, body: {} })),
      },
    })
    expect(
      await odd.run('projects', 'add', dir, '--company', 'c1', '--name', 'x'),
    ).toBe(1)
    expect(odd.err).toEqual(['A API não criou o projeto.'])
    expect(odd.config().projects).toEqual([])
  })

  it('starts the runner', async () => {
    const cli = setup()
    expect(await cli.run('start')).toBe(0)
    expect(cli.startRunner).toHaveBeenCalledOnce()
  })

  it('reports non-Error failures too', async () => {
    const cli = setup()
    cli.startRunner.mockImplementation(() => Promise.reject('estranho'))
    expect(await cli.run('start')).toBe(1)
    expect(cli.err).toEqual(['estranho'])
  })
})
