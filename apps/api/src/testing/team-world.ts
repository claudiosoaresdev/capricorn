import { seedAgent, seedSquad } from './hiring-world.js'
import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'

const at = (day: number) =>
  new Date(`2026-11-${String(day).padStart(2, '0')}T00:00:00Z`)

/**
 * Acme com a Capri (sem squad), o marketing com os squads `launches` (Iara e Bia lideram, Kim
 * não) e `content` (Vera), a tecnologia com `core` (Rui) e, na Beta, um squad e um agente.
 */
export function seedTeamWorld(repos: InMemoryAgentRepositories): void {
  seedAgent(repos, {
    id: 'capri',
    name: 'Capri',
    rank: 'legend',
    roleId: 'board.director',
    iconFace: 9,
    iconScheme: 'a',
    hiredAt: at(1),
  })
  seedSquad(repos, {
    id: 'launches',
    name: 'Lançamentos',
    sector: 'marketing',
    createdAt: at(1),
  })
  seedSquad(repos, {
    id: 'content',
    name: 'Conteúdo',
    sector: 'marketing',
    createdAt: at(2),
  })
  seedSquad(repos, {
    id: 'core',
    name: 'Core',
    sector: 'technology',
    createdAt: at(3),
  })
  seedSquad(repos, {
    id: 'beta-squad',
    name: 'Beta',
    sector: 'marketing',
    companyId: 'beta',
  })
  seedAgent(repos, {
    id: 'iara',
    name: 'Iara',
    roleId: 'marketing.campaign-strategist',
    sector: 'marketing',
    squadId: 'launches',
    iconFace: 4,
    iconScheme: 'a',
    hiredAt: at(4),
  })
  seedAgent(repos, {
    id: 'kim',
    name: 'Kim',
    rank: 'elite',
    roleId: 'marketing.copywriter',
    sector: 'marketing',
    squadId: 'launches',
    iconFace: 3,
    iconScheme: 'b',
    hiredAt: at(5),
  })
  seedAgent(repos, {
    id: 'bia',
    name: 'Bia',
    roleId: 'marketing.paid-media-analyst',
    sector: 'marketing',
    squadId: 'launches',
    iconFace: 5,
    iconScheme: 'a',
    hiredAt: at(6),
  })
  seedAgent(repos, {
    id: 'vera',
    name: 'Vera',
    roleId: 'marketing.copywriter',
    sector: 'marketing',
    squadId: 'content',
    iconFace: 2,
    iconScheme: 'a',
    hiredAt: at(7),
  })
  seedAgent(repos, {
    id: 'rui',
    name: 'Rui',
    roleId: 'technology.qa',
    sector: 'technology',
    squadId: 'core',
    iconFace: 6,
    iconScheme: 'b',
    hiredAt: at(8),
  })
  seedAgent(repos, {
    id: 'beta-agent',
    name: 'Zed',
    companyId: 'beta',
    roleId: 'marketing.copywriter',
    squadId: 'beta-squad',
  })
}
