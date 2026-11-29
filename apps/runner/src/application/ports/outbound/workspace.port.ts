export interface WorkspaceInput {
  /** Pasta do projeto neste computador (o repositório do usuário). */
  readonly projectPath: string
  readonly projectId: string
  /** Slug do plano (`PLAN_SLUG_PATTERN`, até 60). */
  readonly slug: string
  /** Sempre `PLAN_BRANCH_PREFIX + slug`. */
  readonly branch: string
}

/** O commit do que uma execução concluída deixou na worktree do plano. */
export interface WorkspaceCommit {
  /** Caminho da worktree (o que `ensure` devolveu). */
  readonly path: string
  readonly message: string
  /** Quem fez: o commit sai como `<agente> (Capricorn)`. */
  readonly agentName: string
}

/** A worktree do plano: uma por plano, com a branch dele, fora da pasta do usuário. */
export interface WorkspacePort {
  /** Garante a worktree (cria ou reusa) e devolve o caminho dela, o `cwd` da execução. */
  ensure(input: WorkspaceInput): Promise<string>
  /**
   * Faz commit de tudo o que mudou na worktree, na branch do plano (nunca `push`, nunca na pasta
   * do usuário). Sem mudanças, não faz nada e devolve `false`. Rejeita se o git falhar.
   */
  commit(input: WorkspaceCommit): Promise<boolean>
}

/** Não deu para preparar a worktree; a mensagem (pt-BR) vai para o `run.finished` `failed`. */
export class WorkspaceError extends Error {
  override readonly name = 'WorkspaceError'
}
