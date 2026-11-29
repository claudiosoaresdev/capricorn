import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { afterEach, describe, expect, it } from 'vitest'

import { NO_GIT_MESSAGE } from '@capricorn/agents'

import {
  WorkspaceError,
  type WorkspaceInput,
} from '../../../application/ports/outbound/workspace.port.js'
import type { ExecFile } from '../folders/exec-file.js'
import { nodeExecFile } from '../folders/node-exec-file.js'
import {
  GitWorkspace,
  INVALID_WORKSPACE_MESSAGE,
  WORKTREE_FAILED_MESSAGE,
} from './git-workspace.adapter.js'

const BASE = '/home/eu/.capricorn/worktrees'
const PROJECT = '/work/app'
const PATH = `${BASE}/p1/login-novo`
const SAFE = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null']

const INPUT: WorkspaceInput = {
  projectPath: PROJECT,
  projectId: 'p1',
  slug: 'login-novo',
  branch: 'capricorn/plan-login-novo',
}

type Answer = string | Error

/** Responde cada chamada por `-C <pasta> <args>`; grava as chamadas (sem os `-c` de segurança). */
function fakeGit(answers: Record<string, Answer>) {
  const calls: string[] = []
  const exec: ExecFile = async (file, args) => {
    expect(file).toBe('git')
    expect(args.slice(0, 4)).toEqual(SAFE)
    expect(args[4]).toBe('-C')
    const key = args.slice(5).join(' ')
    calls.push(key)
    const answer = answers[key]
    if (answer === undefined) throw new Error(`git? ${key}`)
    if (answer instanceof Error) throw answer
    return { stdout: answer }
  }
  return { exec, calls }
}

const IS_REPO = {
  [`${PROJECT} rev-parse --is-inside-work-tree`]: 'true\n',
  [`${PROJECT} worktree prune`]: '',
}

describe('GitWorkspace', () => {
  it('ensure creates the worktree with a new branch', async () => {
    const { exec, calls } = fakeGit({
      ...IS_REPO,
      [`${PATH} rev-parse --show-prefix`]: new Error('não existe'),
      [`${PROJECT} show-ref --verify --quiet refs/heads/capricorn/plan-login-novo`]:
        new Error('exit 1'),
      [`${PROJECT} worktree add -b capricorn/plan-login-novo ${PATH}`]: '',
    })
    expect(await new GitWorkspace(exec, BASE).ensure(INPUT)).toBe(PATH)
    // o prune (não destrutivo) vem logo antes do add, só quando o caminho não é worktree
    expect(calls.slice(-2)).toEqual([
      `${PROJECT} worktree prune`,
      `${PROJECT} worktree add -b capricorn/plan-login-novo ${PATH}`,
    ])
  })

  it('ensure reuses an existing worktree (no prune)', async () => {
    const { exec, calls } = fakeGit({
      ...IS_REPO,
      [`${PATH} rev-parse --show-prefix`]: '\n',
    })
    expect(await new GitWorkspace(exec, BASE).ensure(INPUT)).toBe(PATH)
    expect(calls).toHaveLength(2)
    expect(calls).not.toContain(`${PROJECT} worktree prune`)
  })

  it('commit adds everything and commits as the agent, hooks off, only with changes', async () => {
    const { exec, calls } = fakeGit({
      [`${PATH} status --porcelain`]: ' M src/a.ts\n?? src/b.ts\n',
      [`${PATH} add -A`]: '',
      [`${PATH} -c user.name=Iara (Capricorn) -c user.email=agentes@capricorn.local -c commit.gpgsign=false commit --no-verify --quiet -m Login: tarefa 1 · Tela`]:
        '',
    })
    const workspace = new GitWorkspace(exec, BASE)
    expect(
      await workspace.commit({
        path: PATH,
        message: 'Login: tarefa 1 · Tela',
        agentName: 'Iara',
      }),
    ).toBe(true)
    expect(calls).toHaveLength(3)

    const clean = fakeGit({ [`${PATH} status --porcelain`]: '' })
    expect(
      await new GitWorkspace(clean.exec, BASE).commit({
        path: PATH,
        message: 'x',
        agentName: 'Iara',
      }),
    ).toBe(false)
    expect(clean.calls).toEqual([`${PATH} status --porcelain`])
  })

  it('a folder inside another repository is not the worktree', async () => {
    const { exec, calls } = fakeGit({
      ...IS_REPO,
      // a home do usuário versionada em git: o caminho está dentro dela, mas não é a raiz
      [`${PATH} rev-parse --show-prefix`]:
        '.capricorn/worktrees/p1/login-novo/\n',
      [`${PROJECT} show-ref --verify --quiet refs/heads/capricorn/plan-login-novo`]:
        new Error('exit 1'),
      [`${PROJECT} worktree add -b capricorn/plan-login-novo ${PATH}`]: '',
    })
    expect(await new GitWorkspace(exec, BASE).ensure(INPUT)).toBe(PATH)
    expect(calls.at(-1)).toContain('worktree add')
  })

  it('ensure checks out an existing branch', async () => {
    const { exec, calls } = fakeGit({
      ...IS_REPO,
      [`${PATH} rev-parse --show-prefix`]: new Error('não existe'),
      [`${PROJECT} show-ref --verify --quiet refs/heads/capricorn/plan-login-novo`]:
        '',
      [`${PROJECT} worktree add ${PATH} capricorn/plan-login-novo`]: '',
    })
    expect(await new GitWorkspace(exec, BASE).ensure(INPUT)).toBe(PATH)
    expect(calls.at(-1)).toBe(
      `${PROJECT} worktree add ${PATH} capricorn/plan-login-novo`,
    )
  })

  it('ensure without git throws NO_GIT_MESSAGE', async () => {
    const { exec, calls } = fakeGit({
      [`${PROJECT} rev-parse --is-inside-work-tree`]: new Error('not a repo'),
    })
    const failure = new GitWorkspace(exec, BASE).ensure(INPUT)
    await expect(failure).rejects.toBeInstanceOf(WorkspaceError)
    await expect(failure).rejects.toThrow(NO_GIT_MESSAGE)
    expect(calls).toHaveLength(1)
  })

  it('a failed worktree add throws WorkspaceError with what git said', async () => {
    const add = `${PROJECT} worktree add ${PATH} capricorn/plan-login-novo`
    const answers: Record<string, Answer> = {
      ...IS_REPO,
      [`${PATH} rev-parse --show-prefix`]: new Error('não existe'),
      [`${PROJECT} show-ref --verify --quiet refs/heads/capricorn/plan-login-novo`]:
        '',
      [add]: Object.assign(new Error('Command failed'), {
        stderr: "fatal: 'capricorn/plan-login-novo' is already checked out\n",
      }),
    }
    const workspace = new GitWorkspace(fakeGit(answers).exec, BASE)
    await expect(workspace.ensure(INPUT)).rejects.toThrow(
      new WorkspaceError(
        `${WORKTREE_FAILED_MESSAGE} fatal: 'capricorn/plan-login-novo' is already checked out`,
      ),
    )

    answers[add] = new Error('sem stderr')
    await expect(workspace.ensure(INPUT)).rejects.toThrow(
      new WorkspaceError(WORKTREE_FAILED_MESSAGE),
    )
  })

  it('concurrent ensure for the same slug runs git once', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    const { exec: inner, calls } = fakeGit({
      ...IS_REPO,
      [`${PATH} rev-parse --show-prefix`]: new Error('não existe'),
      [`${PROJECT} show-ref --verify --quiet refs/heads/capricorn/plan-login-novo`]:
        new Error('exit 1'),
      [`${PROJECT} worktree add -b capricorn/plan-login-novo ${PATH}`]: '',
    })
    const exec: ExecFile = async (file, args) => {
      await held
      return inner(file, args)
    }
    const workspace = new GitWorkspace(exec, BASE)
    const three = [1, 2, 3].map(() => workspace.ensure(INPUT))
    release()
    expect(await Promise.all(three)).toEqual([PATH, PATH, PATH])
    expect(calls.filter((call) => call.includes('worktree add'))).toHaveLength(
      1,
    )
    expect(calls).toHaveLength(5)

    // depois de pronta, a próxima chamada confere de novo (e reusa)
    calls.length = 0
    const reuse = new GitWorkspace(
      fakeGit({ ...IS_REPO, [`${PATH} rev-parse --show-prefix`]: '' }).exec,
      BASE,
    )
    expect(await reuse.ensure(INPUT)).toBe(PATH)
  })

  it('refuses a slug, branch or project id that could leave the worktrees folder', async () => {
    const { exec, calls } = fakeGit({})
    const workspace = new GitWorkspace(exec, BASE)
    const bad: Partial<WorkspaceInput>[] = [
      { slug: '../..', branch: 'capricorn/plan-../..' },
      { slug: 'a--b', branch: 'capricorn/plan-a--b' },
      { slug: 'a'.repeat(61), branch: `capricorn/plan-${'a'.repeat(61)}` },
      { branch: 'main' },
      { branch: 'capricorn/plan-outro' },
      { projectId: '..' },
      { projectId: 'p1/../p2' },
      { projectId: '' },
    ]
    for (const override of bad) {
      await expect(workspace.ensure({ ...INPUT, ...override })).rejects.toThrow(
        new WorkspaceError(INVALID_WORKSPACE_MESSAGE),
      )
    }
    expect(calls).toEqual([])
  })

  it('defaults to ~/.capricorn/worktrees', async () => {
    const home = join(homedir(), '.capricorn', 'worktrees', 'p1', 'login-novo')
    const { exec } = fakeGit({
      ...IS_REPO,
      [`${home} rev-parse --show-prefix`]: '',
    })
    expect(await new GitWorkspace(exec).ensure(INPUT)).toBe(home)
  })
})

describe('GitWorkspace with real git (temporary repository)', () => {
  const dirs: string[] = []
  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    )
  })

  const git = (cwd: string, ...args: string[]) =>
    promisify(execFile)('git', ['-C', cwd, ...args])

  const tempDir = async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'capricorn-ws-')))
    dirs.push(dir)
    return dir
  }

  it('creates the worktree and branch once, then reuses it', async () => {
    const repo = await tempDir()
    const base = await tempDir()
    await git(repo, 'init', '-q', '-b', 'main')
    await writeFile(join(repo, 'README.md'), 'oi\n')
    await git(repo, 'add', 'README.md')
    await git(
      repo,
      '-c',
      'user.name=Teste',
      '-c',
      'user.email=teste@example.com',
      'commit',
      '-q',
      '-m',
      'inicial',
    )
    const workspace = new GitWorkspace(nodeExecFile(), base)
    const input = { ...INPUT, projectPath: repo }

    const [path, again] = await Promise.all([
      workspace.ensure(input),
      workspace.ensure(input),
    ])
    expect(path).toBe(join(base, 'p1', 'login-novo'))
    expect(again).toBe(path)
    const { stdout: branch } = await git(path, 'branch', '--show-current')
    expect(branch.trim()).toBe('capricorn/plan-login-novo')
    expect(await workspace.ensure(input)).toBe(path)

    // a pasta da worktree foi apagada à mão: o prune limpa o registro e o add cria de novo
    await rm(path, { recursive: true, force: true })
    expect(await new GitWorkspace(nodeExecFile(), base).ensure(input)).toBe(
      path,
    )
    const { stdout: again2 } = await git(path, 'branch', '--show-current')
    expect(again2.trim()).toBe('capricorn/plan-login-novo')

    // commit na branch do plano, como o agente, sem mexer na pasta do usuário
    await writeFile(join(path, 'nova.txt'), 'feito\n')
    const ws = new GitWorkspace(nodeExecFile(), base)
    expect(
      await ws.commit({
        path,
        message: 'Login: tarefa 1 · Tela',
        agentName: 'Iara',
      }),
    ).toBe(true)
    expect(await ws.commit({ path, message: 'nada', agentName: 'Iara' })).toBe(
      false,
    )
    const { stdout: log } = await git(
      repo,
      'log',
      '-1',
      '--format=%an <%ae>|%s',
      'capricorn/plan-login-novo',
    )
    expect(log.trim()).toBe(
      'Iara (Capricorn) <agentes@capricorn.local>|Login: tarefa 1 · Tela',
    )
    const { stdout: mine } = await git(repo, 'status', '--porcelain')
    expect(mine.trim()).toBe('')
    const { stdout: head } = await git(repo, 'branch', '--show-current')
    expect(head.trim()).toBe('main')

    const other = await tempDir()
    await expect(
      new GitWorkspace(nodeExecFile(), base).ensure({
        ...input,
        projectPath: other,
      }),
    ).rejects.toThrow(NO_GIT_MESSAGE)
  })
})
