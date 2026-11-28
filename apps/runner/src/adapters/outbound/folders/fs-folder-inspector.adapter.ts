import { basename, join } from 'node:path'

import type { FolderInspection } from '@capricorn/agents'

import {
  type FolderInspectorPort,
  FolderNotFoundError,
  type LinkedProject,
} from '../../../application/ports/outbound/folder-inspector.port.js'
import { normalizeFolderPath } from '../../../domain/folder-path.js'
import type { ExecFile } from './exec-file.js'

/** O mínimo do `node:fs/promises` que a leitura usa (falso nos testes). */
export interface FolderFs {
  stat(path: string): Promise<{ isDirectory(): boolean }>
  readFile(path: string): Promise<string>
  readdir(path: string): Promise<string[]>
  exists(path: string): Promise<boolean>
}

const STACK_LABELS: readonly (readonly [readonly string[], string])[] = [
  [['next'], 'Next'],
  [['react'], 'React'],
  [['@nestjs/core'], 'NestJS'],
  [['fastify'], 'Fastify'],
  [['express'], 'Express'],
  [['typescript'], 'TypeScript'],
  [['prisma', '@prisma/client'], 'Prisma'],
  [['tailwindcss'], 'Tailwind'],
  [['vite'], 'Vite'],
]
const RULE_FILES = ['AGENTS.md', 'CLAUDE.md', 'DESIGN.md', '.cursor/rules']
const SAMPLE_SUFFIXES = ['.example', '.sample', '.template']
const MAX_ITEMS = 8
/**
 * O git roda com a config do repositório; estes `-c` impedem que um `.git/config` da pasta
 * execute código (hooks ou fsmonitor) só por ela ter sido lida.
 */
export const SAFE_GIT_ARGS = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.hooksPath=/dev/null',
] as const
/** Sem permissão: `EACCES`, ou `EPERM` quando é a Privacidade do macOS que bloqueia. */
const DENIED_CODES = new Set(['EACCES', 'EPERM'])

type PackageJson = {
  dependencies?: Record<string, unknown>
  devDependencies?: Record<string, unknown>
  scripts?: Record<string, unknown>
  workspaces?: unknown
}

/** Lê a pasta no disco e no git, sem alterar nada. */
export class FsFolderInspector implements FolderInspectorPort {
  constructor(
    private readonly exec: ExecFile,
    private readonly fs: FolderFs,
    private readonly home?: string,
  ) {}

  async inspect(
    rawPath: string,
    linked: readonly LinkedProject[],
  ): Promise<FolderInspection> {
    const path = normalizeFolderPath(rawPath, this.home)
    const base = {
      path,
      name: basename(path),
      existingProjectId:
        linked.find(
          (project) => normalizeFolderPath(project.path, this.home) === path,
        )?.projectId ?? null,
    }
    await this.assertDirectory(path)

    let entries: string[]
    try {
      entries = await this.fs.readdir(path)
    } catch (error) {
      if (isDenied(error)) return { ...base, ...EMPTY }
      throw error
    }

    const pkg = await this.readJson(join(path, 'package.json'))
    const pnpmGlobs = await this.readPnpmGlobs(path)
    const monorepoTool = this.monorepoTool(pkg, entries)
    const packageDirs =
      monorepoTool === null
        ? []
        : await this.packageDirs(path, [...workspaceGlobs(pkg), ...pnpmGlobs])
    const workspacePkgs = await Promise.all(
      packageDirs.map((dir) => this.readJson(join(dir, 'package.json'))),
    )

    return {
      ...base,
      readable: true,
      git: await this.readGit(path),
      stack: stackOf([pkg, ...workspacePkgs]),
      monorepo:
        monorepoTool === null
          ? null
          : { tool: monorepoTool, packages: packageDirs.length },
      commands: Object.keys(pkg?.scripts ?? {}).slice(0, MAX_ITEMS),
      rules: await this.existing(path, RULE_FILES),
      featureDocs: await this.fs.exists(join(path, 'docs', 'funcionalidades')),
      secrets: entries.filter(isSecretFile).sort(),
    }
  }

  private async assertDirectory(path: string): Promise<void> {
    try {
      const stats = await this.fs.stat(path)
      if (!stats.isDirectory()) throw new FolderNotFoundError(path)
    } catch (error) {
      if (error instanceof FolderNotFoundError) throw error
      if (isDenied(error)) return
      throw new FolderNotFoundError(path)
    }
  }

  private async readGit(path: string): Promise<FolderInspection['git']> {
    const git = async (...args: string[]): Promise<string> =>
      (
        await this.exec('git', [...SAFE_GIT_ARGS, '-C', path, ...args])
      ).stdout.trim()
    let branch: string
    try {
      branch = await git('rev-parse', '--abbrev-ref', 'HEAD')
    } catch {
      return null
    }
    const remote = await git('remote', 'get-url', 'origin').catch(() => null)
    const status = await git('status', '--porcelain').catch(() => '')
    const changed = status.split('\n').filter((line) => line !== '').length
    return { branch, remote: remote === '' ? null : remote, changed }
  }

  private monorepoTool(
    pkg: PackageJson | null,
    entries: readonly string[],
  ): NonNullable<FolderInspection['monorepo']>['tool'] | null {
    if (entries.includes('turbo.json')) return 'turbo'
    if (entries.includes('nx.json')) return 'nx'
    if (entries.includes('pnpm-workspace.yaml')) return 'pnpm'
    return pkg?.workspaces === undefined ? null : 'npm'
  }

  /** Pastas dos globs `dir/*` que têm `package.json`. Só o `/*` final é suportado. */
  private async packageDirs(
    path: string,
    globs: readonly string[],
  ): Promise<string[]> {
    const found: string[] = []
    for (const glob of globs) {
      if (!glob.endsWith('/*')) continue
      const dir = join(path, glob.slice(0, -2))
      let children: string[]
      try {
        children = await this.fs.readdir(dir)
      } catch {
        continue
      }
      for (const child of children) {
        if (await this.fs.exists(join(dir, child, 'package.json')))
          found.push(join(dir, child))
      }
    }
    return found
  }

  private async readPnpmGlobs(path: string): Promise<string[]> {
    let text: string
    try {
      text = await this.fs.readFile(join(path, 'pnpm-workspace.yaml'))
    } catch {
      return []
    }
    return [...text.matchAll(/^\s*-\s*['"]?([^'"\s#]+)['"]?/gm)].map(
      (match) => match[1] as string,
    )
  }

  private async readJson(file: string): Promise<PackageJson | null> {
    try {
      const json: unknown = JSON.parse(await this.fs.readFile(file))
      return typeof json === 'object' && json !== null
        ? (json as PackageJson)
        : null
    } catch {
      return null
    }
  }

  private async existing(
    path: string,
    names: readonly string[],
  ): Promise<string[]> {
    const found: string[] = []
    for (const name of names) {
      if (await this.fs.exists(join(path, name))) found.push(name)
    }
    return found
  }
}

const EMPTY: Omit<FolderInspection, 'path' | 'name' | 'existingProjectId'> = {
  readable: false,
  git: null,
  stack: [],
  monorepo: null,
  commands: [],
  rules: [],
  featureDocs: false,
  secrets: [],
}

function isDenied(error: unknown): boolean {
  return DENIED_CODES.has((error as { code?: unknown }).code as string)
}

/** Une as dependências da raiz e dos pacotes do monorepo antes de mapear os rótulos. */
function stackOf(pkgs: readonly (PackageJson | null)[]): string[] {
  const deps = new Set(
    pkgs.flatMap((pkg) => [
      ...Object.keys(pkg?.dependencies ?? {}),
      ...Object.keys(pkg?.devDependencies ?? {}),
    ]),
  )
  return STACK_LABELS.filter(([names]) => names.some((name) => deps.has(name)))
    .map(([, label]) => label)
    .slice(0, MAX_ITEMS)
}

function workspaceGlobs(pkg: PackageJson | null): string[] {
  const workspaces = pkg?.workspaces
  const list = Array.isArray(workspaces)
    ? workspaces
    : (workspaces as { packages?: unknown } | undefined)?.packages
  return Array.isArray(list)
    ? list.filter((item): item is string => typeof item === 'string')
    : []
}

function isSecretFile(name: string): boolean {
  if (name !== '.env' && !name.startsWith('.env.')) return false
  return !SAMPLE_SUFFIXES.some((suffix) => name.endsWith(suffix))
}
