/** Mensagem quando o Claude Code não está logado: a autenticação é só pelo terminal. */
export const CLAUDE_LOGIN_REQUIRED = 'Faça login no Claude Code pelo terminal'

/** O `claude` terminou com erro (ou não subiu) sem entregar o evento `result`. */
export class ClaudeRunError extends Error {
  override readonly name = 'ClaudeRunError'
}
