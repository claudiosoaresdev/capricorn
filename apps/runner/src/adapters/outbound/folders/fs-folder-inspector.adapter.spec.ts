import { describe, expect, it } from 'vitest'

import { folderInspectionSchema } from '@capricorn/agents'

import { FolderNotFoundError } from '../../../application/ports/outbound/folder-inspector.port.js'
import type { ExecFile } from './exec-file.js'
import {
  type FolderFs,
  FsFolderInspector,
} from './fs-folder-inspector.adapter.js'

const ROOT = '/work/capricorn'

/** `files`: caminho → conteúdo; `dirs`: caminho → nomes dentro. */
function fakeFs(
  files: Record<string, string>,
  dirs: Record<string, string[]>,
  overrides: Partial<FolderFs> = {},
): FolderFs {
  return {
    stat: async (p) => {
      if (p in dirs) return { isDirectory: () => true }
      if (p in files) return { isDirectory: () => false }
      throw Object.assign(new Error('nope'), { code: 'ENOENT' })
    },
    readFile: async (p) => {
      if (p in files) return files[p] as string
      throw new Error('ENOENT')
    },
    readdir: async (p) => {
      if (p in dirs) return dirs[p] as string[]
      throw new Error('ENOENT')
    },
    exists: async (p) => p in files || p in dirs,
    ...overrides,
  }
}

const GIT_PREFIX = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.hooksPath=/dev/null',
  '-C',
]

function gitExec(answers: Record<string, string | Error>): ExecFile {
  return async (file, args) => {
    expect(file).toBe('git')
    expect(args.slice(0, 5)).toEqual(GIT_PREFIX)
    const key = args.slice(6).join(' ')
    const answer = answers[key]
    if (answer === undefined || answer instanceof Error)
      throw answer ?? new Error('git?')
    return { stdout: answer }
  }
}

const GIT_OK = {
  'rev-parse --abbrev-ref HEAD': 'main\n',
  'remote get-url origin': 'git@github.com:x/y.git\n',
  'status --porcelain': ' M a.ts\n?? b.ts\n',
}

describe('FsFolderInspector', () => {
  it('lê um monorepo turbo completo', async () => {
    const fs = fakeFs(
      {
        [`${ROOT}/package.json`]: JSON.stringify({
          dependencies: { next: '1', react: '1' },
          devDependencies: { typescript: '1', '@prisma/client': '1' },
          scripts: { dev: 'x', build: 'y' },
          workspaces: ['apps/*', 'packages/*', 'tools/**'],
        }),
        [`${ROOT}/turbo.json`]: '{}',
        [`${ROOT}/AGENTS.md`]: '',
        [`${ROOT}/.cursor/rules`]: '',
        [`${ROOT}/apps/web/package.json`]: '{}',
        [`${ROOT}/apps/api/package.json`]: '{}',
        [`${ROOT}/packages/ui/package.json`]: '{}',
        [`${ROOT}/packages/config/package.json`]: '{}',
      },
      {
        [ROOT]: [
          'package.json',
          'turbo.json',
          '.env',
          '.env.example',
          '.env.sample',
          '.env.template',
          '.env.local',
          '.envrc',
          'src',
        ],
        [`${ROOT}/apps`]: ['web', 'api', 'notes'],
        [`${ROOT}/packages`]: ['ui', 'config'],
        [`${ROOT}/docs/funcionalidades`]: [],
      },
    )
    const result = await new FsFolderInspector(gitExec(GIT_OK), fs).inspect(
      ROOT,
      [{ projectId: 'p1', path: '/outra' }],
    )
    expect(folderInspectionSchema.parse(result)).toEqual({
      path: ROOT,
      name: 'capricorn',
      readable: true,
      git: { branch: 'main', remote: 'git@github.com:x/y.git', changed: 2 },
      stack: ['Next', 'React', 'TypeScript', 'Prisma'],
      monorepo: { tool: 'turbo', packages: 4 },
      commands: ['dev', 'build'],
      rules: ['AGENTS.md', '.cursor/rules'],
      featureDocs: true,
      secrets: ['.env', '.env.local'],
      existingProjectId: null,
    })
  })

  it('roda o git sem hooks nem fsmonitor, com argumentos e sem shell', async () => {
    const calls: { file: string; args: readonly string[] }[] = []
    const exec: ExecFile = async (file, args) => {
      calls.push({ file, args })
      return { stdout: 'main\n' }
    }
    await new FsFolderInspector(exec, fakeFs({}, { [ROOT]: [] })).inspect(
      ROOT,
      [],
    )
    expect(calls).toEqual(
      [
        ['rev-parse', '--abbrev-ref', 'HEAD'],
        ['remote', 'get-url', 'origin'],
        ['status', '--porcelain'],
      ].map((rest) => ({
        file: 'git',
        args: [
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.hooksPath=/dev/null',
          '-C',
          ROOT,
          ...rest,
        ],
      })),
    )
  })

  it('normaliza o caminho (~, separador no fim) e compara com os ligados normalizados', async () => {
    const fs = fakeFs({}, { [ROOT]: [], '/home/ana/site': [] })
    const inspector = new FsFolderInspector(gitExec({}), fs, '/home/ana')

    const trailing = await inspector.inspect(`${ROOT}/`, [
      { projectId: 'p1', path: `${ROOT}//` },
    ])
    expect(trailing).toMatchObject({
      path: ROOT,
      name: 'capricorn',
      existingProjectId: 'p1',
    })

    const tilde = await inspector.inspect('~/site/', [
      { projectId: 'p2', path: '/home/ana/site' },
    ])
    expect(tilde).toMatchObject({
      path: '/home/ana/site',
      name: 'site',
      existingProjectId: 'p2',
    })
  })

  it('devolve o projeto já ligado ao mesmo caminho', async () => {
    const fs = fakeFs({}, { [ROOT]: [] })
    const result = await new FsFolderInspector(gitExec({}), fs).inspect(ROOT, [
      { projectId: 'p1', path: '/outra' },
      { projectId: 'p2', path: ROOT },
    ])
    expect(result.existingProjectId).toBe('p2')
  })

  it('pasta sem git, sem package.json: tudo vazio', async () => {
    const fs = fakeFs({}, { [ROOT]: [] })
    const result = await new FsFolderInspector(gitExec({}), fs).inspect(
      ROOT,
      [],
    )
    expect(folderInspectionSchema.parse(result)).toMatchObject({
      readable: true,
      git: null,
      stack: [],
      monorepo: null,
      commands: [],
      rules: [],
      featureDocs: false,
      secrets: [],
    })
  })

  it('git sem remote nem status', async () => {
    const fs = fakeFs({}, { [ROOT]: [] })
    const exec = gitExec({ 'rev-parse --abbrev-ref HEAD': 'dev\n' })
    expect(
      (await new FsFolderInspector(exec, fs).inspect(ROOT, [])).git,
    ).toEqual({ branch: 'dev', remote: null, changed: 0 })
    const empty = gitExec({
      'rev-parse --abbrev-ref HEAD': 'dev',
      'remote get-url origin': '\n',
    })
    expect(
      (await new FsFolderInspector(empty, fs).inspect(ROOT, [])).git?.remote,
    ).toBeNull()
  })

  it('lê a stack também dos pacotes do monorepo, na ordem dos rótulos', async () => {
    const fs = fakeFs(
      {
        [`${ROOT}/package.json`]: JSON.stringify({
          devDependencies: { typescript: '1' },
          workspaces: ['apps/*', 'packages/*'],
        }),
        [`${ROOT}/turbo.json`]: '{}',
        [`${ROOT}/apps/web/package.json`]: JSON.stringify({
          dependencies: { next: '1', react: '1' },
        }),
        [`${ROOT}/packages/db/package.json`]: JSON.stringify({
          dependencies: { prisma: '1' },
        }),
        [`${ROOT}/packages/broken/package.json`]: 'not json',
      },
      {
        [ROOT]: ['package.json', 'turbo.json'],
        [`${ROOT}/apps`]: ['web'],
        [`${ROOT}/packages`]: ['db', 'broken'],
      },
    )
    const result = await new FsFolderInspector(gitExec({}), fs).inspect(
      ROOT,
      [],
    )
    expect(result.stack).toEqual(['Next', 'React', 'TypeScript', 'Prisma'])
    expect(result.monorepo).toEqual({ tool: 'turbo', packages: 3 })
  })

  it('limita stack e comandos a 8 e respeita a ordem dos rótulos', async () => {
    const deps = Object.fromEntries(
      [
        'vite',
        'tailwindcss',
        'prisma',
        'typescript',
        'express',
        'fastify',
        '@nestjs/core',
        'react',
        'next',
      ].map((name) => [name, '1']),
    )
    const scripts = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`s${i}`, 'x']),
    )
    const fs = fakeFs(
      {
        [`${ROOT}/package.json`]: JSON.stringify({
          dependencies: deps,
          scripts,
        }),
      },
      { [ROOT]: ['package.json'] },
    )
    const result = await new FsFolderInspector(gitExec({}), fs).inspect(
      ROOT,
      [],
    )
    expect(result.stack).toEqual([
      'Next',
      'React',
      'NestJS',
      'Fastify',
      'Express',
      'TypeScript',
      'Prisma',
      'Tailwind',
    ])
    expect(result.commands).toHaveLength(8)
  })

  it('detecta nx, pnpm (com yaml) e npm (workspaces como objeto)', async () => {
    const nx = fakeFs({}, { [ROOT]: ['nx.json'] })
    expect(
      (await new FsFolderInspector(gitExec({}), nx).inspect(ROOT, [])).monorepo,
    ).toEqual({ tool: 'nx', packages: 0 })

    const pnpm = fakeFs(
      {
        [`${ROOT}/pnpm-workspace.yaml`]:
          'packages:\n  - \'apps/*\'\n  - "libs/*"\n  - tools/*\n',
        [`${ROOT}/apps/a/package.json`]: '{}',
        [`${ROOT}/libs/b/package.json`]: '{}',
      },
      {
        [ROOT]: ['pnpm-workspace.yaml'],
        [`${ROOT}/apps`]: ['a'],
        [`${ROOT}/libs`]: ['b'],
      },
    )
    expect(
      (await new FsFolderInspector(gitExec({}), pnpm).inspect(ROOT, []))
        .monorepo,
    ).toEqual({ tool: 'pnpm', packages: 2 })

    const npm = fakeFs(
      {
        [`${ROOT}/package.json`]: JSON.stringify({
          workspaces: { packages: ['apps/*', 7] },
        }),
        [`${ROOT}/apps/a/package.json`]: '{}',
      },
      { [ROOT]: ['package.json'], [`${ROOT}/apps`]: ['a'] },
    )
    expect(
      (await new FsFolderInspector(gitExec({}), npm).inspect(ROOT, []))
        .monorepo,
    ).toEqual({ tool: 'npm', packages: 1 })

    const odd = fakeFs(
      { [`${ROOT}/package.json`]: JSON.stringify({ workspaces: 'x' }) },
      { [ROOT]: ['package.json'] },
    )
    expect(
      (await new FsFolderInspector(gitExec({}), odd).inspect(ROOT, []))
        .monorepo,
    ).toEqual({ tool: 'npm', packages: 0 })
  })

  it('package.json inválido ou não-objeto é ignorado', async () => {
    for (const content of ['{nope', 'null']) {
      const fs = fakeFs(
        { [`${ROOT}/package.json`]: content },
        { [ROOT]: ['package.json'] },
      )
      const result = await new FsFolderInspector(gitExec({}), fs).inspect(
        ROOT,
        [],
      )
      expect(result.stack).toEqual([])
      expect(result.monorepo).toBeNull()
    }
  })

  it('pasta inexistente ou arquivo: FolderNotFoundError', async () => {
    const fs = fakeFs({ '/arq': 'x' }, {})
    const inspector = new FsFolderInspector(gitExec({}), fs)
    await expect(inspector.inspect('/nada', [])).rejects.toBeInstanceOf(
      FolderNotFoundError,
    )
    await expect(inspector.inspect('/nada', [])).rejects.toMatchObject({
      code: 'folder_not_found',
      message: 'A pasta não existe: /nada',
    })
    await expect(inspector.inspect('/arq', [])).rejects.toBeInstanceOf(
      FolderNotFoundError,
    )
  })

  it.each(['EACCES', 'EPERM'])(
    '%s no stat ou no readdir: readable false e o resto vazio',
    async (code) => {
      const denied = Object.assign(new Error('x'), { code })
      const onStat = fakeFs(
        {},
        {},
        {
          stat: async () => Promise.reject(denied),
          readdir: async () => Promise.reject(denied),
        },
      )
      const a = await new FsFolderInspector(gitExec(GIT_OK), onStat).inspect(
        ROOT,
        [{ projectId: 'p9', path: ROOT }],
      )
      expect(folderInspectionSchema.parse(a)).toMatchObject({
        readable: false,
        git: null,
        stack: [],
        secrets: [],
        existingProjectId: 'p9',
      })
      const onDir = fakeFs(
        {},
        { [ROOT]: [] },
        {
          readdir: async () => Promise.reject(denied),
        },
      )
      expect(
        (await new FsFolderInspector(gitExec(GIT_OK), onDir).inspect(ROOT, []))
          .readable,
      ).toBe(false)
    },
  )

  it('outro erro do readdir é repassado', async () => {
    const fs = fakeFs(
      {},
      { [ROOT]: [] },
      {
        readdir: async () => Promise.reject(new Error('io')),
      },
    )
    await expect(
      new FsFolderInspector(gitExec({}), fs).inspect(ROOT, []),
    ).rejects.toThrow('io')
  })
})
