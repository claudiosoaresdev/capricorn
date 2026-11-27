import { type MemoryProfile, memoryProfileSchema } from '@capricorn/agents'

export const PROFILE_UPDATED = 'Perfil atualizado.'

/**
 * Tool `update_profile` no formato de tool do AI SDK, para a mesma ponte MCP da `claude_code` (o CLI do cérebro
 * a chama como `mcp__capricorn__update_profile`). Recebe o perfil inteiro da memória (substitui o anterior) e o
 * entrega a `onProfile`, que vira o evento `agent.profile`. Entrada inválida não lança: a ponte MCP já valida
 * pelo schema, e se ainda assim chegar algo fora dele o erro de validação volta como texto para o agente, sem
 * quebrar a resposta do chat.
 */
export const createUpdateProfileTool = (
  onProfile: (profile: MemoryProfile) => void,
) => ({
  description:
    'Atualiza o seu perfil da memória (o que aprendeu sobre a empresa, as pessoas e o seu trabalho). Mande o perfil inteiro: as três listas, com o que já estava e o que mudou, porque ele substitui o perfil todo. Até 20 itens curtos por lista.',
  inputSchema: memoryProfileSchema,
  execute: (input: MemoryProfile): Promise<string> => {
    const parsed = memoryProfileSchema.safeParse(input)
    if (!parsed.success) {
      return Promise.resolve(`Perfil não atualizado: ${parsed.error.message}`)
    }
    onProfile(parsed.data)
    return Promise.resolve(PROFILE_UPDATED)
  },
})

export type UpdateProfileTool = ReturnType<typeof createUpdateProfileTool>
