import type { ProcessDueApprovals } from '../../../application/use-cases/process-due-approvals.use-case.js'

/** O que o varredor usa do log (o do Fastify serve). */
export interface SweeperLog {
  error(details: { err: unknown }, message: string): void
}

/**
 * Varredor do Sua vez: a cada `intervalMs` expira os pedidos vencidos e executa os aprovados
 * cuja janela de desfazer acabou. Uma rodada só por vez (a seguinte espera a anterior); erro vai
 * para o log sem derrubar a API. Só o `main.ts` liga; o `stop` fica no `onClose` do app e espera
 * a rodada em andamento terminar (senão um pedido podia ficar `executed` sem agente).
 */
export function startApprovalSweeper(
  processDue: Pick<ProcessDueApprovals, 'execute'>,
  intervalMs = 5_000,
  log: SweeperLog,
): { stop(): Promise<void> } {
  let round: Promise<void> | null = null
  const timer = setInterval(() => {
    if (round) return
    round = processDue
      .execute()
      .then(
        () => undefined,
        (error: unknown) => {
          log.error({ err: error }, 'falha ao processar os pedidos do Sua vez')
        },
      )
      .finally(() => {
        round = null
      })
  }, intervalMs)
  // não segura o processo vivo só por causa do varredor
  timer.unref()
  return {
    stop: async () => {
      clearInterval(timer)
      await round
    },
  }
}
