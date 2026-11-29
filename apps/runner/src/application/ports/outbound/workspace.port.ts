export interface WorkspaceInput {
  /** Pasta do projeto neste computador (o repositório do usuário). */
  readonly projectPath: string
  readonly projectId: string
  /** Slug do plano (`PLAN_SLUG_PATTERN`, até 60). */
  readonly slug: string
  /** Sempre `PLAN_BRANCH_PREFIX + slug`. */
  readonly branch: string
}

/** A worktree do plano: uma por plano, com a branch dele, fora da pasta do usuário. */
export interface WorkspacePort {
  /** Garante a worktree (cria ou reusa) e devolve o caminho dela, o `cwd` da execução. */
  ensure(input: WorkspaceInput): Promise<string>
}

/** Não deu para preparar a worktree; a mensagem (pt-BR) vai para o `run.finished` `failed`. */
export class WorkspaceError extends Error {
  override readonly name = 'WorkspaceError'
}
