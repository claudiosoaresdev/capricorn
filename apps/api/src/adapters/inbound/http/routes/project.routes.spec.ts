import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

async function personWith(role: Role): Promise<string> {
  t = await buildTestApp()
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds: [],
  })
  return (await seedSession(t.deps, { userId })).accessToken
}

const create = (token: string, payload: object, companyId = 'acme') =>
  t.call({
    method: 'POST',
    url: `/companies/${companyId}/projects`,
    token,
    payload,
  })

describe('POST /companies/:companyId/projects', () => {
  it.each(['owner', 'admin'] as const)(
    '%s cria o projeto (nome sem espaços nas pontas)',
    async (role) => {
      const token = await personWith(role)

      const response = await create(token, { name: '  Site  ' })

      expect(response.statusCode).toBe(201)
      const body = response.json<{ id: string; name: string }>()
      expect(body).toEqual({ id: expect.any(String), name: 'Site' })
      expect(t.agents.data.projects.get(body.id)).toMatchObject({
        companyId: 'acme',
        name: 'Site',
      })
    },
  )

  it('POST /projects requires create Project (MEMBER gets 403)', async () => {
    const token = await personWith('member')

    const response = await create(token, { name: 'Site' })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono ou Admin cria projetos.',
    })
    expect(t.agents.data.projects.size).toBe(0)
  })

  it('empresa de que a pessoa não faz parte → 404', async () => {
    const token = await personWith('owner')

    const response = await create(token, { name: 'Site' }, 'outra')

    expect(response.statusCode).toBe(404)
  })

  it('nome vazio → 422', async () => {
    const token = await personWith('owner')

    const response = await create(token, { name: '   ' })

    expect(response.statusCode).toBe(422)
  })
})
