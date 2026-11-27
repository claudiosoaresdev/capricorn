import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

import type { ConfigStorePort } from '../../../application/ports/outbound/config-store.port.js'
import type { KeyVaultPort } from '../../../application/ports/outbound/key-vault.port.js'
import type { ApiSession } from '../../outbound/cloud/api-session.adapter.js'
import type { Prompter } from './prompt.js'

export const USAGE = `Uso: capricorn-runner <comando>

Comandos:
  login                                              entra na sua conta (código por e-mail)
  keys set anthropic                                 guarda a chave da Anthropic no keychain
  projects add <pasta> --company <id> --name <nome>  liga uma pasta deste computador a um projeto novo
  start                                              liga o runner à nuvem e responde os chats`

const PROJECTS_ADD_USAGE =
  'Uso: capricorn-runner projects add <pasta> --company <companyId> --name <nome>'

export type CliSession = Pick<
  ApiSession,
  'requestLoginCode' | 'verifyLoginCode' | 'verifyTwoFactor' | 'request'
>

export interface CliDeps {
  readonly config: ConfigStorePort
  readonly keys: KeyVaultPort
  /** Sessão na API da config (`apiUrl`). */
  readonly session: (apiUrl: string) => CliSession
  /** Criado só por quem pergunta algo (abrir o stdin à toa prende o processo). */
  readonly prompter: () => Prompter
  readonly out: (line: string) => void
  readonly err: (line: string) => void
  /** Liga o runner e só resolve quando ele para. */
  readonly startRunner: () => Promise<void>
  readonly cwd: () => string
}

/** Erro de uso (comando ou argumentos errados): mensagem para o terminal. */
class UsageError extends Error {}

/** Roda um comando da CLI e devolve o código de saída. */
export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        company: { type: 'string' },
        name: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    })
    const command = positionals.join(' ')
    if (values.help === true || positionals.length === 0) {
      deps.out(USAGE)
      return 0
    }
    if (command === 'login') await login(deps)
    else if (command === 'keys set anthropic') await setAnthropicKey(deps)
    else if (positionals[0] === 'projects' && positionals[1] === 'add')
      await addProject(deps, positionals[2], values.company, values.name)
    else if (command === 'start') await deps.startRunner()
    else throw new UsageError(`Comando desconhecido: ${command}\n\n${USAGE}`)
    return 0
  } catch (error) {
    deps.err(error instanceof Error ? error.message : String(error))
    return 1
  }
}

async function withPrompter<T>(
  deps: CliDeps,
  use: (prompter: Prompter) => Promise<T>,
): Promise<T> {
  const prompter = deps.prompter()
  try {
    return await use(prompter)
  } finally {
    prompter.close()
  }
}

async function login(deps: CliDeps): Promise<void> {
  const { apiUrl } = await deps.config.load()
  const session = deps.session(apiUrl)
  await withPrompter(deps, async (prompter) => {
    const email = (await prompter.ask('E-mail: ')).trim()
    await session.requestLoginCode(email)
    const code = await prompter.ask('Código enviado para o seu e-mail: ')
    const step = await session.verifyLoginCode(email, code.trim())
    if (step.status === 'mfa') {
      const second = await prompter.ask(
        'Código do app autenticador (ou de recuperação): ',
      )
      await session.verifyTwoFactor(step.challengeToken, second)
    }
  })
  deps.out('Pronto: o runner entrou na sua conta.')
}

async function setAnthropicKey(deps: CliDeps): Promise<void> {
  const key = (
    await withPrompter(deps, (prompter) =>
      prompter.askSecret('Chave da Anthropic: '),
    )
  ).trim()
  if (key === '') throw new UsageError('Informe a chave.')
  await deps.keys.set('anthropic', key)
  deps.out('Chave da Anthropic guardada no keychain.')
}

async function addProject(
  deps: CliDeps,
  folder: string | undefined,
  companyId: string | undefined,
  name: string | undefined,
): Promise<void> {
  if (folder === undefined || companyId === undefined || name === undefined) {
    throw new UsageError(PROJECTS_ADD_USAGE)
  }
  const path = resolve(deps.cwd(), folder)
  // confere antes de criar na API, para não deixar projeto órfão lá
  const info = await stat(path).catch(() => undefined)
  if (info?.isDirectory() !== true) {
    throw new UsageError(`A pasta do projeto não existe: ${path}`)
  }
  const config = await deps.config.load()
  const { status, body } = await deps
    .session(config.apiUrl)
    .request('POST', `/companies/${encodeURIComponent(companyId)}/projects`, {
      name,
    })
  const created = body as { id?: unknown } | undefined
  if (status !== 201 || typeof created?.id !== 'string') {
    throw new Error('A API não criou o projeto.')
  }
  await deps.config.save({
    ...config,
    projects: [
      ...config.projects.filter((project) => project.path !== path),
      { projectId: created.id, companyId, path },
    ],
  })
  deps.out(`Projeto "${name}" ligado a ${path}.`)
}
