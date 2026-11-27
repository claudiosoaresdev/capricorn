import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'

/**
 * Acme com o projeto `p1` (servido pelo `runner-1`), o projeto `p2` (sem computador), os
 * agentes `agent-1` e `agent-2`, e a Beta com o projeto `p-beta` e o agente `agent-beta`.
 */
export async function seedAgentWorld(
  repos: InMemoryAgentRepositories,
): Promise<void> {
  await repos.projects.create({ id: 'p1', companyId: 'acme', name: 'Site' })
  await repos.projects.create({ id: 'p2', companyId: 'acme', name: 'App' })
  await repos.projects.create({
    id: 'p-beta',
    companyId: 'beta',
    name: 'Beta',
  })
  for (const [id, companyId] of [
    ['agent-1', 'acme'],
    ['agent-2', 'acme'],
    ['agent-beta', 'beta'],
  ] as const) {
    repos.data.agents.set(id, { id, companyId, name: id })
  }
  await repos.projectRunners.upsertMany('runner-1', [
    { projectId: 'p1', path: '/code/site' },
  ])
}
