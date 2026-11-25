import { afterEach, describe, expect, it } from 'vitest'

import {
  buildTestApp,
  invite,
  lastLinkToken,
  ownerWithCompany,
  signUpAndLogin,
  type TestApp,
} from '../../../../testing/app.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

describe('empresa e convites', () => {
  it('fluxo completo: signup 202 → login 200 → /me 200 → POST /companies 201 → convite → e-mail em memória com /l/invite?token=', async () => {
    t = await buildTestApp()
    const signup = await t.call({
      method: 'POST',
      url: '/auth/signup',
      payload: {
        name: 'Ana',
        email: 'ana@exemplo.com',
        password: 'senha-bem-comprida',
      },
    })
    await t.call({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token: lastLinkToken(t, 'verify') },
    })
    const login = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'ana@exemplo.com',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    const { accessToken } = login.json()
    const created = await t.call({
      method: 'POST',
      url: '/companies',
      token: accessToken,
      payload: { name: 'Acme' },
    })
    const { companyId } = created.json()
    const me = await t.call({ method: 'GET', url: '/me', token: accessToken })
    const invite = await t.call({
      method: 'POST',
      url: `/companies/${companyId}/invites`,
      token: accessToken,
      payload: { email: 'Bia@Exemplo.com', role: 'member' },
    })
    const mail = t.transport.sent.at(-1)!

    expect(signup.statusCode).toBe(202)
    expect(login.statusCode).toBe(200)
    expect(created.statusCode).toBe(201)
    expect(created.json()).toEqual({
      companyId: expect.any(String),
      membershipId: expect.any(String),
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().companies).toEqual([
      { companyId, name: 'Acme', role: 'owner', projectIds: [] },
    ])
    expect(invite.statusCode).toBe(201)
    expect(invite.json()).toEqual({ inviteId: expect.any(String) })
    expect(mail.to).toBe('bia@exemplo.com')
    expect(mail.text).toContain('http://localhost:3000/l/invite?token=')
  })

  it('POST /companies exige nome', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const response = await t.call({
      method: 'POST',
      url: '/companies',
      token: accessToken,
      payload: { name: '  ' },
    })
    expect(response.statusCode).toBe(422)
  })

  it('convidar sem e-mail confirmado → 422 email_not_verified', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const created = await t.call({
      method: 'POST',
      url: '/companies',
      token: accessToken,
      payload: { name: 'Acme' },
    })
    const response = await t.call({
      method: 'POST',
      url: `/companies/${created.json().companyId}/invites`,
      token: accessToken,
      payload: { email: 'bia@exemplo.com', role: 'member' },
    })
    expect(response.statusCode).toBe(422)
    expect(response.json().code).toBe('email_not_verified')
  })

  it('convite valida e-mail e papel', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const url = `/companies/${companyId}/invites`
    const badEmail = await t.call({
      method: 'POST',
      url,
      token: ana.accessToken,
      payload: { email: 'bia', role: 'member' },
    })
    const owner = await t.call({
      method: 'POST',
      url,
      token: ana.accessToken,
      payload: { email: 'bia@exemplo.com', role: 'owner' },
    })
    expect(badEmail.statusCode).toBe(422)
    expect(owner.statusCode).toBe(422)
  })

  it('lista e revoga convites pendentes', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { response } = await invite(t, ana.accessToken, companyId, 'admin')
    const { inviteId } = response.json()
    const listed = await t.call({
      method: 'GET',
      url: `/companies/${companyId}/invites`,
      token: ana.accessToken,
    })
    const revoked = await t.call({
      method: 'DELETE',
      url: `/companies/${companyId}/invites/${inviteId}`,
      token: ana.accessToken,
    })
    const after = await t.call({
      method: 'GET',
      url: `/companies/${companyId}/invites`,
      token: ana.accessToken,
    })
    expect(listed.statusCode).toBe(200)
    expect(listed.json()).toEqual({
      invites: [
        {
          inviteId,
          email: 'bia@exemplo.com',
          role: 'admin',
          projectIds: [],
          expiresAt: '2026-01-08T00:00:00.000Z',
        },
      ],
    })
    expect(revoked.statusCode).toBe(204)
    expect(after.json()).toEqual({ invites: [] })
  })

  it('membros: lista, troca papel e remove; membro comum não pode trocar papel', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    const accepted = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token,
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    const bia = accepted.json()
    const members = await t.call({
      method: 'GET',
      url: `/companies/${companyId}/memberships`,
      token: ana.accessToken,
    })
    const biaUrl = `/companies/${companyId}/memberships/${bia.membershipId}`
    const anaMembership = members
      .json()
      .members.find((member: { isYou: boolean }) => member.isYou)
    const forbidden = await t.call({
      method: 'PATCH',
      url: `/companies/${companyId}/memberships/${anaMembership.membershipId}`,
      token: bia.tokens.accessToken,
      payload: { role: 'member' },
    })
    const promoted = await t.call({
      method: 'PATCH',
      url: biaUrl,
      token: ana.accessToken,
      payload: { role: 'admin' },
    })
    const removed = await t.call({
      method: 'DELETE',
      url: biaUrl,
      token: ana.accessToken,
    })
    const biaAfter = await t.call({
      method: 'GET',
      url: `/companies/${companyId}/memberships`,
      token: bia.tokens.accessToken,
    })

    expect(members.statusCode).toBe(200)
    expect(members.json().members).toHaveLength(2)
    expect(members.json().members).toContainEqual({
      membershipId: bia.membershipId,
      name: 'Bia',
      email: 'bia@exemplo.com',
      role: 'member',
      projectIds: [],
      isYou: false,
    })
    expect(forbidden.statusCode).toBe(403)
    expect(promoted.statusCode).toBe(204)
    expect(removed.statusCode).toBe(204)
    expect(biaAfter.statusCode).toBe(404)
  })

  it('PATCH de papel inválido → 422', async () => {
    t = await buildTestApp()
    const { ana, companyId, created } = await ownerWithCompany(t)
    const response = await t.call({
      method: 'PATCH',
      url: `/companies/${companyId}/memberships/${created.json().membershipId}`,
      token: ana.accessToken,
      payload: { role: 'rei' },
    })
    expect(response.statusCode).toBe(422)
  })

  it('empresa sem vínculo → 404', async () => {
    t = await buildTestApp()
    const { companyId } = await ownerWithCompany(t)
    const bia = await signUpAndLogin(t, {
      name: 'Bia',
      email: 'bia@exemplo.com',
    })
    const response = await t.call({
      method: 'GET',
      url: `/companies/${companyId}/invites`,
      token: bia.accessToken,
    })
    expect(response.statusCode).toBe(404)
  })
})
