import type { AgentCard, Team, TeamSquad, TeamsResponse } from '@/lib/api/types'

/** Um agente da árvore (padrão: Dante, Especialista, trabalhando). */
export const agentCard = (over: Partial<AgentCard> = {}): AgentCard => ({
  id: 'a2',
  name: 'Dante',
  rank: 'specialist',
  iconFace: 2,
  iconScheme: 'a',
  roleTitle: 'Redator (copy)',
  canLeadSquad: false,
  hiredAt: '2026-10-01T15:00:00.000Z',
  status: 'working',
  ...over,
})

export const capriCard = agentCard({
  id: 'capri',
  name: 'Capri',
  rank: 'legend',
  roleTitle: null,
  status: 'idle',
})

const vera = agentCard({
  id: 'a1',
  name: 'Vera',
  rank: 'elite',
  iconFace: 1,
  iconScheme: 'b',
  roleTitle: 'Líder de marketing',
  canLeadSquad: true,
})
const dante = agentCard()
const kim = agentCard({
  id: 'a3',
  name: 'Kim',
  rank: 'operator',
  roleTitle: 'Designer de criativos',
  status: 'idle',
})
const iara = agentCard({
  id: 'a4',
  name: 'Iara',
  rank: 'recruit',
  roleTitle: 'Estrategista de campanha',
  canLeadSquad: true,
  hiredAt: '2026-11-20T15:00:00.000Z',
  status: 'new',
})

/** Um squad (padrão: Squad Lançamentos do Paper, líder automático Vera). */
export const teamSquad = (over: Partial<TeamSquad> = {}): TeamSquad => ({
  id: 's1',
  name: 'Squad Lançamentos',
  leader: { id: 'a1', name: 'Vera', rank: 'elite' },
  leaderMode: 'auto',
  leaderSetByName: null,
  createdByName: null,
  createdAt: '2026-10-12T15:00:00.000Z',
  agents: [vera, dante, kim, iara],
  ...over,
})

/** Squad Conteúdo sem líder: só o Kim, cuja função não lidera. */
export const leaderlessSquad = teamSquad({
  id: 's2',
  name: 'Squad Conteúdo',
  leader: null,
  createdByName: 'Ana',
  createdAt: '2026-11-03T15:00:00.000Z',
  agents: [agentCard({ ...kim, id: 'a5' })],
})

/** Squad Docs, líder escolhido pela Ana. */
export const docsSquad = teamSquad({
  id: 's3',
  name: 'Squad Docs',
  leader: { id: 'a6', name: 'Rook', rank: 'specialist' },
  leaderMode: 'manual',
  leaderSetByName: 'Ana',
  agents: [
    agentCard({
      id: 'a6',
      name: 'Rook',
      rank: 'specialist',
      roleTitle: null,
      status: 'idle',
    }),
  ],
})

export const marketingTeam = (
  squads = [teamSquad(), leaderlessSquad],
): Team => ({
  id: 't1',
  sector: 'marketing',
  label: 'Marketing',
  squads,
})

export const technologyTeam = (squads = [docsSquad]): Team => ({
  id: 't2',
  sector: 'technology',
  label: 'Tecnologia',
  squads,
})

/** `GET /teams` do Paper reduzido: Capri, Marketing (2 squads) e Tecnologia. */
export const teamsResponse = (
  over: Partial<TeamsResponse> = {},
): TeamsResponse => ({
  capri: capriCard,
  teams: [marketingTeam(), technologyTeam()],
  ...over,
})
