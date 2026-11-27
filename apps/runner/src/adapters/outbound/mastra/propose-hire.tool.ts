import { z } from 'zod'

import { type HireProposal, hireProposalSchema } from '@capricorn/agents'

export const PROPOSAL_SENT =
  'Pedido de contratação enviado para o Sua vez. A contratação só acontece se uma pessoa aprovar.'

/** Entrada plana para a ponte MCP: exatamente um entre `squadId` e `newSquadName`. */
const proposeHireInputSchema = z.object({
  roleId: z.string().describe('Id da função a contratar'),
  squadId: z.string().optional().describe('Id de um squad que já existe'),
  newSquadName: z
    .string()
    .optional()
    .describe('Nome de um squad novo (use no lugar do squadId)'),
  reason: z.string().describe('Por que essa contratação ajuda a empresa'),
})
type ProposeHireInput = z.infer<typeof proposeHireInputSchema>

const notSent = (why: string) => `Pedido não enviado: ${why}`

/**
 * Tool `propose_hire` no formato de tool do AI SDK, na mesma ponte MCP da `claude_code` (o CLI do cérebro a
 * chama como `mcp__capricorn__propose_hire`). Só a Capri a recebe. Converte a entrada plana em `HireProposal`,
 * valida e entrega a `onProposal`, que vira o evento `approval.requested`. Nada é contratado aqui: a pessoa
 * decide no Sua vez. Entrada inválida volta como texto, sem lançar nem propor.
 */
export const createProposeHireTool = (
  onProposal: (proposal: HireProposal) => void,
) => ({
  description:
    'Pede ao Sua vez a contratação de um agente: a função (roleId), o squad (squadId de um que existe, ou newSquadName para criar um) e o motivo. Exatamente um entre squadId e newSquadName. A contratação só acontece se uma pessoa aprovar.',
  inputSchema: proposeHireInputSchema,
  execute: (input: ProposeHireInput): Promise<string> => {
    const hasId = input.squadId !== undefined
    const hasName = input.newSquadName !== undefined
    if (hasId === hasName) {
      return Promise.resolve(
        notSent('informe exatamente um entre squadId e newSquadName.'),
      )
    }
    const parsed = hireProposalSchema.safeParse({
      roleId: input.roleId,
      squad: hasId ? { id: input.squadId } : { newName: input.newSquadName },
      reason: input.reason,
    })
    if (!parsed.success) {
      return Promise.resolve(notSent(parsed.error.message))
    }
    onProposal(parsed.data)
    return Promise.resolve(PROPOSAL_SENT)
  },
})

export type ProposeHireTool = ReturnType<typeof createProposeHireTool>
