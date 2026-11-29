import { z } from 'zod'

import { type PlanProposal, planProposedPayload } from '@capricorn/agents'

import { checkEvent } from './event-check.js'

export const PLAN_SENT =
  'Plano enviado. Ele aparece no chat como rascunho; nada roda até uma pessoa clicar em Iniciar plano.'

/** Entrada para a ponte MCP: só os tipos; os limites e as regras são do `planProposedPayload`. */
const proposePlanInputSchema = z.object({
  title: z.string().describe('Título curto do plano'),
  summary: z.string().describe('Resumo do que o plano entrega'),
  estimateUsd: z.number().describe('Custo estimado em dólares'),
  estimateMinutes: z.number().describe('Tempo estimado em minutos'),
  tasks: z
    .array(
      z.object({
        n: z.number().describe('Número da tarefa: 1, 2, 3… na ordem'),
        title: z.string().describe('Título da tarefa'),
        acceptance: z
          .string()
          .describe('Critério de aceite: como saber que ficou pronta'),
        squadId: z.string().describe('Id do squad que faz a tarefa'),
        dependsOn: z
          .array(z.number())
          .describe('Números das tarefas anteriores de que esta depende'),
      }),
    )
    .describe('Tarefas de trabalho, até 12'),
})
type ProposePlanInput = z.infer<typeof proposePlanInputSchema>

const notSent = (why: string) => `Plano não enviado: ${why}`

/**
 * Tool `propose_plan` (só a Capri, no chat com `planning`), na ponte MCP como `mcp__capricorn__propose_plan`.
 * Valida com o `planProposedPayload` e confere que cada squad é um dos `squadIds` (os de `brief.planning`);
 * plano válido vai para `onPlan`, que vira o evento `plan.proposed` (um rascunho no chat; chamar de novo
 * substitui). Inválido volta como texto para o modelo corrigir, sem enviar nada.
 */
export const createProposePlanTool = (
  squadIds: readonly string[],
  onPlan: (proposal: PlanProposal) => void,
) => ({
  description:
    'Propõe um plano: título, resumo, estimativas e as tarefas de trabalho (cada uma com n, aceite, squadId e dependências). O sistema acrescenta "Verificar os critérios" e "Documentar". O plano vira um rascunho no chat; nada roda até uma pessoa clicar em Iniciar plano. Chamar de novo substitui o rascunho.',
  inputSchema: proposePlanInputSchema,
  execute: (input: ProposePlanInput): Promise<string> => {
    const checked = checkEvent(
      planProposedPayload,
      { type: 'plan.proposed', plan: input },
      'plan',
    )
    if (!checked.ok) return Promise.resolve(notSent(checked.why))
    const { plan } = checked.data
    const unknown = plan.tasks.find((task) => !squadIds.includes(task.squadId))
    if (unknown !== undefined) {
      const known = squadIds.length === 0 ? 'nenhum' : squadIds.join(', ')
      return Promise.resolve(
        notSent(
          `a tarefa ${unknown.n} usa o squad ${unknown.squadId}, que não existe. Squads: ${known}.`,
        ),
      )
    }
    onPlan(plan)
    return Promise.resolve(PLAN_SENT)
  },
})

export type ProposePlanTool = ReturnType<typeof createProposePlanTool>
