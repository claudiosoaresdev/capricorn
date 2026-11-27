import { type Rank, RANK_ORDER } from '@capricorn/authz'

export interface AgentModel {
  id: string
  label: string
  cliAlias: 'haiku' | 'sonnet' | 'opus'
  minRank: Rank
}

/** Só Claude por enquanto: do mais fraco para o mais forte. */
export const AGENT_MODELS: readonly AgentModel[] = [
  {
    id: 'haiku-5.5',
    label: 'Haiku 5.5',
    cliAlias: 'haiku',
    minRank: 'recruit',
  },
  {
    id: 'sonnet-5.5',
    label: 'Sonnet 5.5',
    cliAlias: 'sonnet',
    minRank: 'operator',
  },
  { id: 'opus-5.5', label: 'Opus 5.5', cliAlias: 'opus', minRank: 'elite' },
]

const unlocked = (model: AgentModel, rank: Rank) =>
  RANK_ORDER[rank] >= RANK_ORDER[model.minRank]

/** Todos os modelos; os acima do rank vêm travados, nunca somem. */
export function modelsForRank(
  rank: Rank,
): (AgentModel & { locked: boolean })[] {
  return AGENT_MODELS.map((m) => ({ ...m, locked: !unlocked(m, rank) }))
}

/** O mais forte liberado para o rank. */
export function defaultModelFor(rank: Rank): string {
  return AGENT_MODELS.filter((m) => unlocked(m, rank)).at(-1)!.id
}

export function isModelAllowed(modelId: string, rank: Rank): boolean {
  const model = AGENT_MODELS.find((m) => m.id === modelId)
  return model !== undefined && unlocked(model, rank)
}

export function cliAliasFor(modelId: string): AgentModel['cliAlias'] {
  const model = AGENT_MODELS.find((m) => m.id === modelId)
  if (!model) throw new Error(`Modelo desconhecido: ${modelId}`)
  return model.cliAlias
}
