import type { ProcessDueApprovals } from '../../../application/use-cases/process-due-approvals.use-case.js'

/** O que o varredor usa do log (o do Fastify serve). */
export interface SweeperLog {
  error(details: { err: unknown }, message: string): void
}

/**
 * Varredor do Sua vez: a cada `intervalMs` expira os pedidos vencidos e executa os aprovados
 * cuja janela de desfazer acabou. Uma rodada só por vez (a seguinte espera a anterior); erro vai
 * para o log sem derrubar a API. Só o `main.ts` liga; o `stop` fica no `onClose` do app.
 */
export function startApprovalSweeper(
  process: Pick<ProcessDueApprovals, 'execute'>,
  intervalMs = 5_000,
  log: SweeperLog,
): { stop(): void } {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    process
      .execute()
      .catch((error: unknown) => {
        log.error({ err: error }, 'falha ao processar os pedidos do Sua vez')
      })
      .finally(() => {
        running = false
      })
  }, intervalMs)
  // não segura o processo vivo só por causa do varredor
  timer.unref()
  return {
    stop: () => {
      clearInterval(timer)
    },
  }
}
