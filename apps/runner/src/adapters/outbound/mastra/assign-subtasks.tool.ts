import { z } from 'zod'

import { type SubtaskAssignment, taskSubtasksPayload } from '@capricorn/agents'

import { checkEvent } from './event-check.js'

export const SUBTASKS_SENT = 'Subtarefas enviadas ao squad.'
export const ALREADY_ASSIGNED = 'Você já distribuiu esta tarefa.'

/** Entrada para a ponte MCP: os limites são do `taskSubtasksPayload`. */
const assignSubtasksInputSchema = z.object({
  subtasks: z
    .array(
      z.object({
        title: z.string().describe('Título da subtarefa'),
        detail: z.string().describe('O que fazer, com o que for preciso saber'),
        assigneeId: z.string().describe('Id do agente do squad que faz'),
      }),
    )
    .describe('Até 8 subtarefas'),
})
type AssignSubtasksInput = z.infer<typeof assignSubtasksInputSchema>

const notSent = (why: string) => `Subtarefas não enviadas: ${why}`

/**
 * Tool `assign_subtasks` (`mcp__capricorn__assign_subtasks`), do líder na execução `distribute`. Valida com o
 * `taskSubtasksPayload` e confere que cada responsável é um dos `memberIds` (o `squadMembers` do
 * `task.assign`); válido vai para `onSubtasks`, que vira o evento `task.subtasks`. Uma vez por execução: depois
 * de distribuir, recusa. Recusa volta como texto, sem enviar nada (e não gasta a vez).
 */
export const createAssignSubtasksTool = (
  memberIds: readonly string[],
  onSubtasks: (subtasks: SubtaskAssignment[]) => void,
) => {
  let assigned = false
  return {
    description:
      'Distribui a tarefa ao squad (assign_subtasks): até 8 subtarefas, cada uma com título, detalhe e o id de quem faz (assigneeId, um agente do squad). Chame uma vez.',
    inputSchema: assignSubtasksInputSchema,
    execute: (input: AssignSubtasksInput): Promise<string> => {
      if (assigned) return Promise.resolve(ALREADY_ASSIGNED)
      const checked = checkEvent(taskSubtasksPayload, {
        type: 'task.subtasks',
        subtasks: input.subtasks,
      })
      if (!checked.ok) return Promise.resolve(notSent(checked.why))
      const { subtasks } = checked.data
      const outside = [
        ...new Set(
          subtasks
            .map((subtask) => subtask.assigneeId)
            .filter((id) => !memberIds.includes(id)),
        ),
      ]
      if (outside.length > 0) {
        return Promise.resolve(
          notSent(
            `${outside.join(', ')} não ${outside.length === 1 ? 'é' : 'são'} do squad. Pode receber: ${memberIds.join(', ')}.`,
          ),
        )
      }
      assigned = true
      onSubtasks(subtasks)
      return Promise.resolve(SUBTASKS_SENT)
    },
  }
}

export type AssignSubtasksTool = ReturnType<typeof createAssignSubtasksTool>
