import { findCatalogRole, type Personality } from '@capricorn/agents'
import type { Membership } from '@capricorn/auth'
import { defineAbilityForPerson, type Role } from '@capricorn/authz'

import type { HireApprovalPayload } from '../application/services/hire-candidate.js'
import { seedAgentWorld } from './agent-world.js'
import { seedAgent, seedSquad } from './hiring-world.js'
import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'

export const APPROVAL_CREATED_AT = new Date('2026-11-27T12:00:00Z')

const personality: Personality = {
  tone: 'warm',
  pace: 'concise',
  stance: 'bold',
  reporting: 'bullets',
  blurb: 'Calorosa e rápida.',
}

const copywriter = findCatalogRole('marketing.copywriter')!

/** Pedido da Capri: Kim, redator, no squad `squad-mkt` (Lançamentos). */
export const hirePayload = (
  overrides: Partial<HireApprovalPayload> = {},
): HireApprovalPayload => ({
  proposal: {
    roleId: copywriter.id,
    squad: { id: 'squad-mkt' },
    reason: 'Falta redator',
  },
  candidate: {
    name: 'Kim',
    iconFace: 4,
    iconScheme: 'b',
    personality,
    reportSample: '• Oi',
    modelId: 'haiku-5.5',
  },
  role: { id: copywriter.id, title: copywriter.title, sector: 'marketing' },
  squadName: 'Lançamentos',
  ...overrides,
})

/** Ana (Dona), Bruno (Admin), Caio (Membro de `p1`) e Duda (Membro de `p2`), na Acme. */
export const approvalMemberships: Membership[] = [
  {
    id: 'm1',
    userId: 'u-ana',
    companyId: 'acme',
    role: 'owner',
    projectIds: [],
  },
  {
    id: 'm2',
    userId: 'u-bruno',
    companyId: 'acme',
    role: 'admin',
    projectIds: [],
  },
  {
    id: 'm3',
    userId: 'u-caio',
    companyId: 'acme',
    role: 'member',
    projectIds: ['p1'],
  },
  {
    id: 'm4',
    userId: 'u-duda',
    companyId: 'acme',
    role: 'member',
    projectIds: ['p2'],
  },
]

const approvalNames = new Map([
  ['u-ana', 'Ana'],
  ['u-bruno', 'Bruno'],
  ['u-caio', 'Caio'],
  ['u-duda', 'Duda'],
])

/** As portas de pessoas que montam o item do Sua vez (quem decide e o nome de quem decidiu). */
export const approvalPeople = {
  memberships: {
    listByCompany: async (companyId: string) =>
      approvalMemberships.filter((m) => m.companyId === companyId),
  },
  users: {
    findById: async (id: string) => {
      const name = approvalNames.get(id)
      return name ? { name } : null
    },
  },
}

/** Regras da pessoa (de `approvalMemberships`) e o id dela. */
export function personOf(userId: string) {
  const membership = approvalMemberships.find((m) => m.userId === userId)!
  const role: Role = membership.role
  return {
    userId,
    ability: defineAbilityForPerson({
      kind: 'person',
      userId,
      companyId: 'acme',
      role,
      projectIds: membership.projectIds,
    }),
  }
}

/**
 * Acme com os projetos e agentes de `seedAgentWorld`, a Capri (`agent-1`), o squad
 * `squad-mkt` do marketing e um pedido de contratação pendente `a1` em `p1`.
 */
export async function seedApprovalWorld(
  repos: InMemoryAgentRepositories,
  payload: HireApprovalPayload = hirePayload(),
): Promise<void> {
  await seedAgentWorld(repos)
  seedAgent(repos, {
    id: 'agent-1',
    name: 'Capri',
    rank: 'legend',
    roleId: 'board.director',
    iconFace: 9,
    iconScheme: 'a',
  })
  seedSquad(repos, {
    id: 'squad-mkt',
    name: 'Lançamentos',
    sector: 'marketing',
  })
  for (const [id, name] of approvalNames) repos.data.userNames.set(id, name)
  await repos.approvals.create({
    id: 'a1',
    companyId: 'acme',
    projectId: 'p1',
    type: 'hire',
    requestedByAgentId: 'agent-1',
    runId: 'run-1',
    payload,
    createdAt: APPROVAL_CREATED_AT,
    expiresAt: new Date(APPROVAL_CREATED_AT.getTime() + 86_400_000),
  })
}
