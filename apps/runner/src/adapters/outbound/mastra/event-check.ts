import { z } from 'zod'

/**
 * Campos de envelope dos eventos (`runId`, `agentId`, `taskId`): quem envia preenche os de verdade; aqui só um
 * marcador, para que a parte do agente seja julgada pelo schema exato do evento (com os refines dele).
 */
const ENVELOPE = { runId: 'run', agentId: 'agent', taskId: 'task' } as const

const ptBR = z.locales.ptBR().localeError

/**
 * Valida a parte do agente com o schema exportado do evento, antes de qualquer envio: a API não confirma um
 * evento inválido, e um evento sem confirmação seria reenviado para sempre. Erros em pt-BR (mensagens do zod em
 * pt-BR e as do próprio schema), um por item, `caminho: mensagem`; `root` é tirado do começo do caminho
 * (ex.: `plan` em `plan.tasks.0.n`), para o caminho bater com a entrada da tool.
 */
export function checkEvent<T>(
  schema: z.ZodType<T>,
  fields: Record<string, unknown>,
  root?: string,
): { ok: true; data: T } | { ok: false; why: string } {
  const parsed = schema.safeParse({ ...ENVELOPE, ...fields }, { error: ptBR })
  if (parsed.success) return { ok: true, data: parsed.data }
  const why = parsed.error.issues
    .map((issue) => {
      const path = issue.path[0] === root ? issue.path.slice(1) : issue.path
      return path.length === 0
        ? issue.message
        : `${path.join('.')}: ${issue.message}`
    })
    .join('; ')
  return { ok: false, why }
}
