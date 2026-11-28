import { randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { ConfigStorePort } from '../../../application/ports/outbound/config-store.port.js'
import { FolderNotFoundError } from '../../../application/ports/outbound/folder-inspector.port.js'
import {
  parseRunnerConfig,
  type RunnerConfig,
} from '../../../domain/runner-config.js'

export interface JsonConfigStoreOptions {
  /** Diretório da config. Padrão: `~/.capricorn`. */
  readonly dir?: string
  /** `apiUrl` de uma config nova. Padrão: `http://localhost:3333`. */
  readonly apiUrl?: string
}

const DEFAULT_API_URL = 'http://localhost:3333'

/**
 * Config em `<dir>/runner.json` (diretório 0700, arquivo 0600; não guarda segredos).
 * A existência das pastas dos projetos é checada em `save` (ao adicionar), não em `load`:
 * uma pasta movida depois não faz o projeto sumir da config, só falha ao rodar.
 */
export class JsonConfigStore implements ConfigStorePort {
  private readonly dir: string
  private readonly apiUrl: string

  constructor(options: JsonConfigStoreOptions = {}) {
    this.dir = options.dir ?? join(homedir(), '.capricorn')
    this.apiUrl = options.apiUrl ?? DEFAULT_API_URL
  }

  private get file(): string {
    return join(this.dir, 'runner.json')
  }

  async load(): Promise<RunnerConfig> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      const created: RunnerConfig = {
        apiUrl: this.apiUrl,
        runnerId: randomUUID(),
        projects: [],
      }
      await this.write(created)
      return created
    }
    return parseRunnerConfig(JSON.parse(text))
  }

  async save(config: RunnerConfig): Promise<void> {
    const valid = parseRunnerConfig(config)
    // Só valida o que entra ou muda: uma pasta já ligada que sumiu depois não impede ligar outra
    // (e a entrada antiga fica como está, sem a config ser mexida em silêncio).
    const stored = (await this.load()).projects
    for (const project of valid.projects) {
      const unchanged = stored.some(
        (old) =>
          old.projectId === project.projectId &&
          old.companyId === project.companyId &&
          old.path === project.path,
      )
      if (!unchanged) await assertDirectory(project.path)
    }
    await this.write(valid)
  }

  private async write(config: RunnerConfig): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    await writeFile(this.file, `${JSON.stringify(config, null, 2)}\n`, {
      mode: 0o600,
    })
    // `mode` só vale na criação; garante também para arquivos já existentes.
    await chmod(this.file, 0o600)
  }
}

async function assertDirectory(path: string): Promise<void> {
  const info = await stat(path).catch(() => undefined)
  if (info === undefined) throw new FolderNotFoundError(path)
  if (!info.isDirectory())
    throw new Error(`O caminho do projeto não é uma pasta: ${path}`)
}
