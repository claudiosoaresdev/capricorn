import { z } from 'zod'

import {
  taskCompletePayload,
  type TaskOutcome,
  taskOutcomeSchema,
} from '@capricorn/agents'

import { checkEvent } from './event-check.js'

export const COMPLETION_SENT = 'Registrado.'
export const ALREADY_COMPLETED = 'Você já concluiu esta etapa.'

/** A conclusão que o cérebro entrega (vira `task.complete`). */
export interface Completion {
  readonly outcome: TaskOutcome
  readonly note: string
}

/** Entrada plana para a ponte MCP: as regras são do `taskCompletePayload`. */
const completeTaskInputSchema = z.object({
  outcome: taskOutcomeSchema.describe(
    'done (aceite cumprido) ou rework (precisa refazer)',
  ),
  note: z
    .string()
    .describe('O que foi conferido; no rework, o que falta (obrigatório)'),
})
type CompleteTaskInput = z.infer<typeof completeTaskInputSchema>

const notSent = (why: string) => `Conclusão não registrada: ${why}`

/**
 * Tool `complete_task` (`mcp__capricorn__complete_task`), de quem revisa, verifica ou documenta. Valida com o
 * `taskCompletePayload` (`rework` precisa de nota); válido vai para `onComplete`, que vira o evento
 * `task.complete`. Uma vez por execução; recusa volta como texto, sem enviar nada (e não gasta a vez).
 */
export const createCompleteTaskTool = (
  onComplete: (completion: Completion) => void,
) => {
  let completed = false
  return {
    description:
      'Fecha esta etapa: done quando o aceite foi cumprido, rework com a nota do que falta. Chame uma vez.',
    inputSchema: completeTaskInputSchema,
    execute: (input: CompleteTaskInput): Promise<string> => {
      if (completed) return Promise.resolve(ALREADY_COMPLETED)
      const checked = checkEvent(taskCompletePayload, {
        type: 'task.complete',
        outcome: input.outcome,
        note: input.note,
      })
      if (!checked.ok) return Promise.resolve(notSent(checked.why))
      completed = true
      onComplete({ outcome: checked.data.outcome, note: checked.data.note })
      return Promise.resolve(COMPLETION_SENT)
    },
  }
}

export type CompleteTaskTool = ReturnType<typeof createCompleteTaskTool>
