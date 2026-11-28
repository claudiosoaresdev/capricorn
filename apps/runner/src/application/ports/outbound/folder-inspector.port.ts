import type { FolderInspection } from '@capricorn/agents'

export interface LinkedProject {
  readonly projectId: string
  readonly path: string
}

/** Lê a pasta escolhida (git, stack, comandos, regras, segredos). */
export interface FolderInspectorPort {
  inspect(
    path: string,
    linked: readonly LinkedProject[],
  ): Promise<FolderInspection>
}

/** A pasta não existe (ou não é uma pasta). */
export class FolderNotFoundError extends Error {
  override readonly name = 'FolderNotFoundError'
  readonly code = 'folder_not_found'

  constructor(path: string) {
    super(`A pasta não existe: ${path}`)
  }
}
