import { homedir } from 'node:os'
import { join, relative, resolve } from 'node:path'

import {
  NO_GIT_MESSAGE,
  PLAN_BRANCH_PREFIX,
  PLAN_SLUG_PATTERN,
} from '@capricorn/agents'

import {
  type WorkspaceCommit,
  WorkspaceError,
  type WorkspaceInput,
  type WorkspacePort,
} from '../../../application/ports/outbound/workspace.port.js'
import type { ExecFile } from '../folders/exec-file.js'
import { SAFE_GIT_ARGS } from '../folders/fs-folder-inspector.adapter.js'

/** O `task.assign` trouxe slug, branch ou projeto que não formam um caminho seguro. */
export const INVALID_WORKSPACE_MESSAGE = 'A worktree do plano é inválida.'
/** Prefixo do erro quando o `git worktree add` falha (segue o que o git disse, se disse). */
export const WORKTREE_FAILED_MESSAGE = 'Não deu para criar a worktree do plano.'

const MAX_SLUG_LENGTH = 60
/** E-mail dos commits dos agentes na branch do plano. */
export const AGENT_COMMIT_EMAIL = 'agentes@capricorn.local'

/** O `projectId` vira uma pasta: só letras, dígitos, `_` e `-`. */
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]+$/

/**
 * Uma worktree por plano em `<baseDir>/<projectId>/<slug>`, na branch `capricorn/plan-<slug>`.
 * Só roda `rev-parse`, `show-ref`, `worktree prune`, `worktree add` e, na worktree, `status`, `add` e
 * `commit` (sem shell, com os `SAFE_GIT_ARGS`, hooks desligados): nunca mexe na pasta nem na branch
 * atual do usuário e nunca faz `push`. Antes do `worktree add` numa pasta que não é worktree, o
 * `worktree prune` (não destrutivo) limpa o registro de uma worktree cuja pasta foi apagada — sem
 * isso o git recusa a branch "já em uso" nela. Chamadas ao mesmo caminho enquanto uma está em
 * andamento recebem a mesma promessa (três execuções do plano não criam a worktree juntas).
 */
export class GitWorkspace implements WorkspacePort {
  private readonly inFlight = new Map<string, Promise<string>>()

  constructor(
    private readonly exec: ExecFile,
    private readonly baseDir: string = join(
      homedir(),
      '.capricorn',
      'worktrees',
    ),
  ) {}

  ensure(input: WorkspaceInput): Promise<string> {
    let path: string
    try {
      path = this.pathFor(input)
    } catch (error) {
      return Promise.reject(error as Error)
    }
    const current = this.inFlight.get(path)
    if (current) return current
    const next = this.prepare(input, path).finally(() =>
      this.inFlight.delete(path),
    )
    this.inFlight.set(path, next)
    return next
  }

  /** Valida de novo o que veio da nuvem e garante que o caminho fica sob `<baseDir>/<projectId>/`. */
  private pathFor({ projectId, slug, branch }: WorkspaceInput): string {
    const valid =
      PROJECT_ID_PATTERN.test(projectId) &&
      slug.length <= MAX_SLUG_LENGTH &&
      PLAN_SLUG_PATTERN.test(slug) &&
      branch === PLAN_BRANCH_PREFIX + slug
    const root = resolve(this.baseDir, projectId)
    const path = resolve(root, slug)
    if (!valid || relative(root, path) !== slug)
      throw new WorkspaceError(INVALID_WORKSPACE_MESSAGE)
    return path
  }

  private async prepare(
    { projectPath, branch }: WorkspaceInput,
    path: string,
  ): Promise<string> {
    if (!(await this.ok(projectPath, 'rev-parse', '--is-inside-work-tree')))
      throw new WorkspaceError(NO_GIT_MESSAGE)
    if (await this.isWorktreeRoot(path)) return path
    const exists = await this.ok(
      projectPath,
      'show-ref',
      '--verify',
      '--quiet',
      `refs/heads/${branch}`,
    )
    const add = exists
      ? ['worktree', 'add', path, branch]
      : ['worktree', 'add', '-b', branch, path]
    try {
      await this.git(projectPath, 'worktree', 'prune')
      await this.git(projectPath, ...add)
    } catch (error) {
      const said = String((error as { stderr?: unknown }).stderr ?? '').trim()
      throw new WorkspaceError(
        said === ''
          ? WORKTREE_FAILED_MESSAGE
          : `${WORKTREE_FAILED_MESSAGE} ${said}`,
      )
    }
    return path
  }

  async commit({
    path,
    message,
    agentName,
  }: WorkspaceCommit): Promise<boolean> {
    if ((await this.git(path, 'status', '--porcelain')) === '') return false
    await this.git(path, 'add', '-A')
    await this.git(
      path,
      '-c',
      `user.name=${agentName} (Capricorn)`,
      '-c',
      `user.email=${AGENT_COMMIT_EMAIL}`,
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--no-verify',
      '--quiet',
      '-m',
      message,
    )
    return true
  }

  /**
   * O caminho já é a raiz de uma worktree: `--show-prefix` vazio. Uma pasta dentro de outro
   * repositório (a home versionada, por exemplo) devolve um prefixo e não conta.
   */
  private async isWorktreeRoot(path: string): Promise<boolean> {
    try {
      return (await this.git(path, 'rev-parse', '--show-prefix')) === ''
    } catch {
      return false
    }
  }

  private async ok(cwd: string, ...args: string[]): Promise<boolean> {
    try {
      await this.git(cwd, ...args)
      return true
    } catch {
      return false
    }
  }

  private async git(cwd: string, ...args: string[]): Promise<string> {
    return (
      await this.exec('git', [...SAFE_GIT_ARGS, '-C', cwd, ...args])
    ).stdout.trim()
  }
}
