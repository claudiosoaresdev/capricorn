import type { SpendingView } from '@/lib/api/types'

type SpendingSquad = SpendingView['squads'][number]

/** Um squad dos Limites (padrão: Squad Lançamentos, 84% de US$ 500). */
export const spendingSquad = (
  over: Partial<SpendingSquad> = {},
): SpendingSquad => ({
  id: 's1',
  name: 'Squad Lançamentos',
  sector: 'marketing',
  limitUsd: 500,
  spentUsd: 420,
  state: 'warning',
  ...over,
})

/** Dados de teste dos Limites do mês (Paper "Limites · Visão geral · Padrão"). */
export const spendingView = (
  over: Partial<SpendingView> = {},
): SpendingView => ({
  month: {
    label: '2026-11',
    startsAt: '2026-11-01T03:00:00.000Z',
    renewsAt: '2026-12-01T03:00:00.000Z',
    daysLeft: 5,
  },
  company: {
    name: 'Capricorn Labs',
    limitUsd: 2000,
    spentUsd: 1240,
    state: 'ok',
    averagePerDayUsd: 48,
  },
  byKind: { models: 486, claudeCli: 534, media: 220 },
  squads: [
    spendingSquad(),
    spendingSquad({
      id: 's2',
      name: 'Squad Docs',
      sector: 'technology',
      limitUsd: 400,
      spentUsd: 312,
      state: 'ok',
    }),
    spendingSquad({
      id: 's3',
      name: 'Squad Testes',
      sector: 'technology',
      limitUsd: null,
      spentUsd: 224,
      state: 'unlimited',
    }),
  ],
  topAgents: [
    { id: 'a1', name: 'Nyx', iconFace: 1, iconScheme: 'a', spentUsd: 141 },
    { id: 'a2', name: 'Rook', iconFace: 2, iconScheme: 'b', spentUsd: 118 },
    { id: 'a3', name: 'Juno', iconFace: 3, iconScheme: 'a', spentUsd: 77.5 },
  ],
  ...over,
})
