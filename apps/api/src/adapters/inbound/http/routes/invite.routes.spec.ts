import { afterEach, describe, expect, it } from 'vitest'

import {
  buildTestApp,
  invite,
  ownerWithCompany,
  signUpAndLogin,
  type TestApp,
} from '../../../../testing/app.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

describe('POST /invites/accept', () => {
  it('sem conta: cria a pessoa já confirmada, entra na empresa e devolve tokens', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token,
        name: ' Bia ',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    const me = await t.call({
      method: 'GET',
      url: '/me',
      token: response.json().tokens.accessToken,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      membershipId: expect.any(String),
      tokens: {
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        sessionId: expect.any(String),
        expiresIn: 900,
      },
    })
    expect(me.json().user).toMatchObject({ name: 'Bia', emailVerified: true })
    expect(me.json().companies).toEqual([
      { companyId, name: 'Acme', role: 'member', projectIds: [] },
    ])
  })

  it('com conta e token de acesso: entra na empresa sem criar sessão nova', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const bia = await signUpAndLogin(t, {
      name: 'Bia',
      email: 'bia@exemplo.com',
    })
    const { token } = await invite(t, ana.accessToken, companyId)
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      token: bia.accessToken,
      payload: { token },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ membershipId: expect.any(String) })
  })

  it('aceitar convite já sendo membro → 409 already_member', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const bia = await signUpAndLogin(t, {
      name: 'Bia',
      email: 'bia@exemplo.com',
    })
    const { token } = await invite(t, ana.accessToken, companyId)
    const biaUser = await t.deps.users.findByEmail('bia@exemplo.com')
    await t.deps.memberships.create({
      id: 'm-bia',
      userId: biaUser!.id,
      companyId,
      role: 'member',
      projectIds: [],
    })
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      token: bia.accessToken,
      payload: { token },
    })
    const memberships = await t.deps.memberships.listForUser(biaUser!.id)
    expect(response.statusCode).toBe(409)
    expect(response.json().code).toBe('already_member')
    expect(memberships).toHaveLength(1)
  })

  it('sem token mas com e-mail que já tem conta → 403 pedindo para entrar', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    await signUpAndLogin(t, { name: 'Bia', email: 'bia@exemplo.com' })
    const { token } = await invite(t, ana.accessToken, companyId)
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token,
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message:
        'Já existe uma conta com este e-mail. Entre para aceitar o convite.',
    })
  })

  it('conta de outro e-mail → 422 invite_email_mismatch', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      token: ana.accessToken,
      payload: { token },
    })
    expect(response.statusCode).toBe(422)
    expect(response.json().code).toBe('invite_email_mismatch')
  })

  it('sem token e sem nome/senha/aparelho → 422; token de acesso inválido → 401', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    const missing = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: { token, name: 'Bia' },
    })
    const badBearer = await t.call({
      method: 'POST',
      url: '/invites/accept',
      token: 'lixo',
      payload: { token },
    })
    const longDevice = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token,
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'x'.repeat(41),
      },
    })
    expect(missing.statusCode).toBe(422)
    expect(missing.json().code).toBe('invalid_request')
    expect(badBearer.statusCode).toBe(401)
    expect(longDevice.statusCode).toBe(422)
  })

  it('convite inválido → 401 invalid_token', async () => {
    t = await buildTestApp()
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token: 'nada',
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('invalid_token')
  })

  it('nenhuma resposta contém passwordHash ou tokenHash', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token,
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    await t.call({
      method: 'GET',
      url: `/companies/${companyId}/invites`,
      token: ana.accessToken,
    })
    await t.call({
      method: 'GET',
      url: `/companies/${companyId}/memberships`,
      token: ana.accessToken,
    })
    await t.call({ method: 'GET', url: '/me', token: ana.accessToken })
    await t.call({
      method: 'GET',
      url: '/auth/sessions',
      token: ana.accessToken,
    })
    expect(t.responses.length).toBeGreaterThan(8)
    for (const response of t.responses) {
      expect(response.body).not.toContain('passwordHash')
      expect(response.body).not.toContain('tokenHash')
      expect(response.body).not.toContain('hashed:')
      expect(response.body).not.toContain('digest:')
    }
  })
})
