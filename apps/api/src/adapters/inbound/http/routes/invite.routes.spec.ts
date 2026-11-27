import { afterEach, describe, expect, it, vi } from 'vitest'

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

describe('POST /invites/preview', () => {
  it('convite pendente: empresa, quem convidou, papel e e-mail; sem token de acesso', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId, 'admin')
    const response = await t.call({
      method: 'POST',
      url: '/invites/preview',
      payload: { token },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      companyName: 'Acme',
      inviterName: 'Ana',
      role: 'admin',
      email: 'bia@exemplo.com',
    })
    expect(response.body).not.toContain('tokenHash')
    expect(response.body).not.toContain('digest:')
  })

  it('prévia não consome: o convite ainda pode ser aceito', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const { token } = await invite(t, ana.accessToken, companyId)
    await t.call({
      method: 'POST',
      url: '/invites/preview',
      payload: { token },
    })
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
    expect(accepted.statusCode).toBe(200)
  })

  it('desconhecido, aceito, revogado e expirado: o mesmo 401 invalid_token', async () => {
    t = await buildTestApp()
    const { ana, companyId } = await ownerWithCompany(t)
    const accepted = await invite(t, ana.accessToken, companyId)
    await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token: accepted.token,
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    const revoked = await invite(t, ana.accessToken, companyId)
    await t.call({
      method: 'DELETE',
      url: `/companies/${companyId}/invites/${revoked.response.json().inviteId}`,
      token: ana.accessToken,
    })
    const expired = await invite(t, ana.accessToken, companyId)
    t.deps.clock.advance(7 * 24 * 60 * 60 * 1000)
    const bodies = new Set<string>()
    for (const token of [
      'nada',
      accepted.token,
      revoked.token,
      expired.token,
    ]) {
      const response = await t.call({
        method: 'POST',
        url: '/invites/preview',
        payload: { token },
      })
      expect(response.statusCode).toBe(401)
      bodies.add(response.body)
    }
    expect([...bodies]).toEqual([
      JSON.stringify({
        code: 'invalid_token',
        message: 'Convite inválido ou expirado.',
      }),
    ])
  })

  it('GET deixou de existir: o token não trafega na URL', async () => {
    t = await buildTestApp()
    const response = await t.call({
      method: 'GET',
      url: '/invites/preview?token=abc',
    })
    expect(response.statusCode).toBe(404)
  })

  it('sem token ou token vazio → 422 invalid_request', async () => {
    t = await buildTestApp()
    const missing = await t.call({
      method: 'POST',
      url: '/invites/preview',
      payload: {},
    })
    const empty = await t.call({
      method: 'POST',
      url: '/invites/preview',
      payload: { token: '' },
    })
    expect(missing.statusCode).toBe(422)
    expect(missing.json().code).toBe('invalid_request')
    expect(empty.statusCode).toBe(422)
  })

  it('21ª consulta do mesmo IP em 15 min → 429 com Retry-After', async () => {
    t = await buildTestApp()
    const statuses: number[] = []
    let last
    for (let index = 0; index < 21; index += 1) {
      last = await t.call({
        method: 'POST',
        url: '/invites/preview',
        payload: { token: 'nada' },
      })
      statuses.push(last.statusCode)
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true)
    expect(statuses[20]).toBe(429)
    expect(last?.json().code).toBe('rate_limited')
    expect(Number(last?.headers['retry-after'])).toBeGreaterThan(0)
  })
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

  it('aceite sem sessão nova (caso de uso sem tokens) devolve só o vínculo', async () => {
    t = await buildTestApp()
    vi.spyOn(t.container.auth.acceptInvite, 'execute').mockResolvedValueOnce({
      membershipId: 'm-1',
    } as Awaited<ReturnType<typeof t.container.auth.acceptInvite.execute>>)
    const response = await t.call({
      method: 'POST',
      url: '/invites/accept',
      payload: {
        token: 'qualquer',
        name: 'Bia',
        password: 'senha-bem-comprida',
        deviceName: 'Mac',
      },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ membershipId: 'm-1' })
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
