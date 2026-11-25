import { afterEach, describe, expect, it } from 'vitest'

import {
  buildTestApp,
  lastLinkToken,
  PASSWORD,
  signUpAndLogin,
  type TestApp,
} from '../../../../testing/app.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

const FORBIDDEN_FIELDS = [
  'passwordHash',
  'tokenHash',
  'codeHash',
  'secretEncrypted',
] as const

/** Corpo do e-mail de código mostra "482 913"; devolve "482913". */
function lastLoginCode(app: TestApp): string {
  const mail = app.transport.sent.at(-1)!
  const match = /(\d{3}) (\d{3})/.exec(mail.text)
  return `${match![1]}${match![2]}`
}

async function enableTwoFactor(accessToken: string) {
  const setup = await t.call({
    method: 'POST',
    url: '/auth/2fa/setup',
    token: accessToken,
    payload: { currentPassword: PASSWORD },
  })
  const enable = await t.call({
    method: 'POST',
    url: '/auth/2fa/enable',
    token: accessToken,
    payload: { code: '123456' },
  })
  return { setup, enable }
}

function login(
  email = 'ana@exemplo.com',
  headers: Record<string, string> = {},
) {
  return t.call({
    method: 'POST',
    url: '/auth/login',
    headers,
    payload: { email, password: PASSWORD, deviceName: 'Mac' },
  })
}

describe('cadastro e e-mail', () => {
  it('signup com e-mail existente responde igual (202, mesmo corpo)', async () => {
    t = await buildTestApp()
    const payload = {
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: PASSWORD,
    }
    const first = await t.call({ method: 'POST', url: '/auth/signup', payload })
    const second = await t.call({
      method: 'POST',
      url: '/auth/signup',
      payload: { ...payload, email: ' Ana@Exemplo.COM ' },
    })
    expect(first.statusCode).toBe(202)
    expect(second.statusCode).toBe(202)
    expect(second.body).toBe(first.body)
    expect(t.transport.sent.map((mail) => mail.subject)).toEqual([
      'Confirme seu e-mail',
      'Você já tem uma conta no Capricorn',
    ])
  })

  it('signup valida nome, e-mail e senha', async () => {
    t = await buildTestApp()
    const blankName = await t.call({
      method: 'POST',
      url: '/auth/signup',
      payload: { name: '   ', email: 'ana@exemplo.com', password: PASSWORD },
    })
    const badEmail = await t.call({
      method: 'POST',
      url: '/auth/signup',
      payload: { name: 'Ana', email: 'ana', password: PASSWORD },
    })
    const weak = await t.call({
      method: 'POST',
      url: '/auth/signup',
      payload: { name: 'Ana', email: 'ana@exemplo.com', password: 'curta' },
    })
    expect(blankName.statusCode).toBe(422)
    expect(blankName.json()).toMatchObject({ code: 'invalid_request' })
    expect(badEmail.statusCode).toBe(422)
    expect(weak.statusCode).toBe(422)
    expect(weak.json().code).toBe('weak_password')
  })

  it('signup: 11º cadastro do mesmo IP na hora → 429', async () => {
    t = await buildTestApp()
    const statuses: number[] = []
    for (let index = 0; index < 11; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/signup',
        payload: {
          name: 'Ana',
          email: `p${index}@exemplo.com`,
          password: PASSWORD,
        },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses.slice(0, 10).every((status) => status === 202)).toBe(true)
    expect(statuses[10]).toBe(429)
  })

  it('verify-email confirma com o token do e-mail; token repetido → 401', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const token = lastLinkToken(t, 'verify')
    const ok = await t.call({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token },
    })
    const again = await t.call({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token },
    })
    const me = await t.call({ method: 'GET', url: '/me', token: accessToken })
    expect(ok.statusCode).toBe(204)
    expect(again.statusCode).toBe(401)
    expect(me.json().user.emailVerified).toBe(true)
  })

  it('verify-email/resend exige token, reenvia e o 4º pedido na hora → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const anonymous = await t.call({
      method: 'POST',
      url: '/auth/verify-email/resend',
    })
    const statuses: number[] = []
    for (let index = 0; index < 4; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/verify-email/resend',
        token: accessToken,
      })
      statuses.push(response.statusCode)
    }
    expect(anonymous.statusCode).toBe(401)
    expect(statuses).toEqual([202, 202, 202, 429])
  })
})

describe('login e sessões', () => {
  it('login devolve o par de tokens e GET /me mostra a pessoa', async () => {
    t = await buildTestApp()
    const tokens = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const me = await t.call({
      method: 'GET',
      url: '/me',
      token: tokens.accessToken,
    })
    expect(tokens).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      sessionId: expect.any(String),
      expiresIn: 900,
    })
    expect(me.statusCode).toBe(200)
    expect(me.json()).toEqual({
      user: {
        id: expect.any(String),
        name: 'Ana',
        email: 'ana@exemplo.com',
        emailVerified: false,
      },
      companies: [],
      twoFactor: { enabled: false, recoveryCodesLeft: 0 },
    })
  })

  it('login com senha errada → 401 genérico', async () => {
    t = await buildTestApp()
    await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const response = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'ana@exemplo.com',
        password: 'errada-errada',
        deviceName: 'Mac',
      },
    })
    expect(response.statusCode).toBe(401)
    expect(response.json()).toEqual({
      code: 'invalid_credentials',
      message: 'E-mail ou senha incorretos.',
    })
  })

  it('login recusa celular e nome de aparelho vazio ou com mais de 40 caracteres', async () => {
    t = await buildTestApp()
    const base = { email: 'ana@exemplo.com', password: PASSWORD }
    const mobile = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: { ...base, deviceName: 'iPhone', deviceKind: 'mobile' },
    })
    const blank = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: { ...base, deviceName: '   ' },
    })
    const long = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: { ...base, deviceName: 'x'.repeat(41) },
    })
    expect([mobile.statusCode, blank.statusCode, long.statusCode]).toEqual([
      422, 422, 422,
    ])
  })

  it('login 6ª tentativa no mesmo e-mail+IP em 15 min → 429 com Retry-After', async () => {
    t = await buildTestApp()
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      statuses.push((await login()).statusCode)
    }
    const last = t.responses.at(-1)!
    const otherEmail = await login('bia@exemplo.com')
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0)
    expect(last.json()).toEqual({
      code: 'rate_limited',
      message: 'Muitas tentativas. Espere um pouco e tente de novo.',
    })
    expect(otherEmail.statusCode).toBe(401)
  })

  it('login: 21ª tentativa do mesmo IP em 15 min, com e-mails diferentes → 429', async () => {
    t = await buildTestApp()
    const statuses: number[] = []
    for (let index = 0; index < 21; index += 1) {
      statuses.push((await login(`p${index}@exemplo.com`)).statusCode)
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true)
    expect(statuses[20]).toBe(429)
  })

  it('limite por IP usa o X-Forwarded-For com TRUST_PROXY=true', async () => {
    t = await buildTestApp({ TRUST_PROXY: 'true' })
    for (let index = 0; index < 5; index += 1) {
      await login('ana@exemplo.com', { 'x-forwarded-for': '203.0.113.1' })
    }
    const sameIp = await login('ana@exemplo.com', {
      'x-forwarded-for': '203.0.113.1',
    })
    const otherIp = await login('ana@exemplo.com', {
      'x-forwarded-for': '203.0.113.2',
    })
    expect(sameIp.statusCode).toBe(429)
    expect(otherIp.statusCode).toBe(401)
  })

  it('refresh troca o par; logout encerra a sessão', async () => {
    t = await buildTestApp()
    const tokens = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const refreshed = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: tokens.refreshToken },
    })
    const logout = await t.call({
      method: 'POST',
      url: '/auth/logout',
      token: refreshed.json().accessToken,
    })
    const after = await t.call({
      method: 'GET',
      url: '/me',
      token: refreshed.json().accessToken,
    })
    expect(refreshed.statusCode).toBe(200)
    expect(refreshed.json()).toMatchObject({
      sessionId: tokens.sessionId,
      expiresIn: 900,
    })
    expect(logout.statusCode).toBe(204)
    expect(after.statusCode).toBe(401)
    expect(after.json().code).toBe('session_revoked')
  })

  it('GET /auth/sessions lista os aparelhos e marca o atual', async () => {
    t = await buildTestApp()
    const first = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    await login()
    const response = await t.call({
      method: 'GET',
      url: '/auth/sessions',
      token: first.accessToken,
    })
    expect(response.statusCode).toBe(200)
    const { sessions } = response.json()
    expect(sessions).toHaveLength(2)
    expect(sessions).toContainEqual({
      id: first.sessionId,
      deviceName: 'Mac',
      deviceKind: 'desktop',
      lastUsedAt: '2026-01-01T00:00:00.000Z',
      current: true,
    })
  })

  it('DELETE /auth/sessions/:id revoga um aparelho próprio', async () => {
    t = await buildTestApp()
    const first = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const second = (await login()).json()
    const revoke = await t.call({
      method: 'DELETE',
      url: `/auth/sessions/${second.sessionId}`,
      token: first.accessToken,
    })
    const after = await t.call({
      method: 'GET',
      url: '/me',
      token: second.accessToken,
    })
    expect(revoke.statusCode).toBe(204)
    expect(after.statusCode).toBe(401)
  })

  it('DELETE /auth/sessions/:id alheio → 404', async () => {
    t = await buildTestApp()
    const ana = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const bia = await signUpAndLogin(t, {
      name: 'Bia',
      email: 'bia@exemplo.com',
    })
    const response = await t.call({
      method: 'DELETE',
      url: `/auth/sessions/${bia.sessionId}`,
      token: ana.accessToken,
    })
    const biaStill = await t.call({
      method: 'GET',
      url: '/me',
      token: bia.accessToken,
    })
    expect(response.statusCode).toBe(404)
    expect(response.json().code).toBe('not_found')
    expect(biaStill.statusCode).toBe(200)
  })

  it('(rev.) PATCH /auth/sessions/:id com nome vazio ou > 40 → 422; DELETE ?scope=others devolve {revoked: n}', async () => {
    t = await buildTestApp()
    const current = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    await login()
    await login()
    const url = `/auth/sessions/${current.sessionId}`
    const blank = await t.call({
      method: 'PATCH',
      url,
      token: current.accessToken,
      payload: { deviceName: '  ' },
    })
    const long = await t.call({
      method: 'PATCH',
      url,
      token: current.accessToken,
      payload: { deviceName: 'x'.repeat(41) },
    })
    const renamed = await t.call({
      method: 'PATCH',
      url,
      token: current.accessToken,
      payload: { deviceName: '  MacBook da Ana  ' },
    })
    const others = await t.call({
      method: 'DELETE',
      url: '/auth/sessions?scope=others',
      token: current.accessToken,
    })
    const list = await t.call({
      method: 'GET',
      url: '/auth/sessions',
      token: current.accessToken,
    })
    expect(blank.statusCode).toBe(422)
    expect(long.statusCode).toBe(422)
    expect(renamed.statusCode).toBe(204)
    expect(others.statusCode).toBe(200)
    expect(others.json()).toEqual({ revoked: 2 })
    expect(list.json().sessions).toEqual([
      expect.objectContaining({ deviceName: 'MacBook da Ana', current: true }),
    ])
  })

  it('DELETE /auth/sessions sem scope=others → 422', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const response = await t.call({
      method: 'DELETE',
      url: '/auth/sessions',
      token: accessToken,
    })
    expect(response.statusCode).toBe(422)
  })
})

describe('código por e-mail', () => {
  it('(rev.) código por e-mail: request 202 → e-mail em memória com 6 dígitos → verify 200 com tokens', async () => {
    t = await buildTestApp()
    await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const request = await t.call({
      method: 'POST',
      url: '/auth/login/code/request',
      payload: { email: 'ana@exemplo.com', deviceName: 'Mac' },
    })
    const code = lastLoginCode(t)
    const verify = await t.call({
      method: 'POST',
      url: '/auth/login/code/verify',
      payload: { email: 'ana@exemplo.com', code, deviceName: 'Mac' },
    })
    expect(request.statusCode).toBe(202)
    expect(code).toMatch(/^\d{6}$/)
    expect(verify.statusCode).toBe(200)
    expect(verify.json()).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 900,
    })
  })

  it('(rev.) respostas de request idênticas para e-mail existente e inexistente; 4º pedido em 15 min → 429', async () => {
    t = await buildTestApp()
    await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const request = (email: string) =>
      t.call({
        method: 'POST',
        url: '/auth/login/code/request',
        payload: { email, deviceName: 'Mac' },
      })
    const existing = await request('ana@exemplo.com')
    const missing = await request('ninguem@exemplo.com')
    await request('ana@exemplo.com')
    const third = await request('ANA@exemplo.com ')
    await request('ana@exemplo.com')
    const fourth = t.responses.at(-1)!
    expect(third.statusCode).toBe(202)
    expect(existing.statusCode).toBe(202)
    expect(missing.statusCode).toBe(202)
    expect(missing.body).toBe(existing.body)
    expect(fourth.statusCode).toBe(429)
  })

  it('code/request: 21º pedido do mesmo IP na hora → 429', async () => {
    t = await buildTestApp()
    let last = 0
    for (let index = 0; index < 21; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/login/code/request',
        payload: { email: `p${index}@exemplo.com`, deviceName: 'Mac' },
      })
      last = response.statusCode
    }
    expect(last).toBe(429)
  })

  it('code/verify valida o formato e limita a 20 por IP em 15 min', async () => {
    t = await buildTestApp()
    const badFormat = await t.call({
      method: 'POST',
      url: '/auth/login/code/verify',
      payload: { email: 'ana@exemplo.com', code: '12ab56', deviceName: 'Mac' },
    })
    const statuses: number[] = []
    for (let index = 0; index < 21; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/login/code/verify',
        payload: {
          email: 'ana@exemplo.com',
          code: '000000',
          deviceName: 'Mac',
        },
      })
      statuses.push(response.statusCode)
    }
    expect(badFormat.statusCode).toBe(422)
    expect(statuses[0]).toBe(401)
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('senha', () => {
  it('forgot 4º pedido na hora → 429; respostas 202 idênticas para e-mail existente e inexistente', async () => {
    t = await buildTestApp()
    await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    const forgot = (email: string) =>
      t.call({
        method: 'POST',
        url: '/auth/password/forgot',
        payload: { email },
      })
    const existing = await forgot('ana@exemplo.com')
    const missing = await forgot('ninguem@exemplo.com')
    await forgot('ana@exemplo.com')
    const third = await forgot(' ANA@exemplo.com')
    await forgot('ana@exemplo.com')
    const fourth = t.responses.at(-1)!
    expect(third.statusCode).toBe(202)
    expect(existing.statusCode).toBe(202)
    expect(missing.statusCode).toBe(202)
    expect(missing.body).toBe(existing.body)
    expect(fourth.statusCode).toBe(429)
    expect(fourth.headers['retry-after']).toBeDefined()
  })

  it('reset troca a senha pelo link do e-mail e derruba as sessões', async () => {
    t = await buildTestApp()
    const tokens = await signUpAndLogin(t, { email: 'ana@exemplo.com' })
    await t.call({
      method: 'POST',
      url: '/auth/password/forgot',
      payload: { email: 'ana@exemplo.com' },
    })
    const reset = await t.call({
      method: 'POST',
      url: '/auth/password/reset',
      payload: {
        token: lastLinkToken(t, 'reset'),
        newPassword: 'outra-senha-comprida',
      },
    })
    const old = await t.call({
      method: 'GET',
      url: '/me',
      token: tokens.accessToken,
    })
    const relogin = await t.call({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'ana@exemplo.com',
        password: 'outra-senha-comprida',
        deviceName: 'Mac',
      },
    })
    expect(reset.statusCode).toBe(204)
    expect(old.statusCode).toBe(401)
    expect(relogin.statusCode).toBe(200)
  })

  it('change troca a senha com a atual certa', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const response = await t.call({
      method: 'POST',
      url: '/auth/password/change',
      token: accessToken,
      payload: {
        currentPassword: PASSWORD,
        newPassword: 'outra-senha-comprida',
      },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ revoked: 0 })
    expect(t.transport.sent.at(-1)?.subject).toBe('Sua senha foi alterada')
  })

  it('(rev.) password/change 6ª tentativa errada em 15 min → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/password/change',
        token: accessToken,
        payload: {
          currentPassword: 'errada-errada',
          newPassword: 'outra-senha-comprida',
        },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
  })
})

describe('pareamento', () => {
  it('pairing: start → redeem → status paired', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const start = await t.call({
      method: 'POST',
      url: '/auth/pairing',
      token: accessToken,
    })
    const { pairingId, code, expiresAt } = start.json()
    const pending = await t.call({
      method: 'GET',
      url: `/auth/pairing/${pairingId}`,
      token: accessToken,
    })
    const redeem = await t.call({
      method: 'POST',
      url: '/auth/pairing/redeem',
      payload: { code, deviceName: 'iPhone da Ana' },
    })
    const paired = await t.call({
      method: 'GET',
      url: `/auth/pairing/${pairingId}`,
      token: accessToken,
    })
    expect(start.statusCode).toBe(201)
    expect(expiresAt).toBe('2026-01-01T00:02:00.000Z')
    expect(pending.json()).toEqual({ status: 'pending' })
    expect(redeem.statusCode).toBe(200)
    expect(redeem.json()).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 900,
    })
    expect(paired.json()).toEqual({
      status: 'paired',
      deviceName: 'iPhone da Ana',
    })
  })

  it('redeem: 11ª tentativa do mesmo IP no minuto → 429', async () => {
    t = await buildTestApp()
    const statuses: number[] = []
    for (let index = 0; index < 11; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/pairing/redeem',
        payload: { code: 'nada', deviceName: 'iPhone' },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses[0]).toBe(401)
    expect(statuses[10]).toBe(429)
  })
})

describe('duas etapas', () => {
  it('(rev.) duas etapas: setup → enable → logout → login devolve mfaRequired → 2fa/verify 200 com tokens', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const { setup, enable } = await enableTwoFactor(accessToken)
    await t.call({ method: 'POST', url: '/auth/logout', token: accessToken })
    const challenge = await login()
    const verify = await t.call({
      method: 'POST',
      url: '/auth/2fa/verify',
      payload: {
        challengeToken: challenge.json().challengeToken,
        code: '654321',
        deviceName: 'Mac',
      },
    })
    expect(setup.statusCode).toBe(200)
    expect(setup.json()).toEqual({
      otpauthUri: expect.stringMatching(/^otpauth:\/\/totp\//),
      secret: 'JBSWY3DPEHPK3PXP',
    })
    expect(enable.statusCode).toBe(200)
    expect(enable.json().recoveryCodes).toHaveLength(10)
    expect(challenge.statusCode).toBe(200)
    expect(challenge.json()).toEqual({
      mfaRequired: true,
      challengeToken: expect.any(String),
      expiresIn: 300,
    })
    expect(verify.statusCode).toBe(200)
    expect(verify.json()).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 900,
    })
  })

  it('(rev.) 2fa/verify com o mesmo código duas vezes → segunda 401 invalid_code', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const verify = async () => {
      const challenge = (await login()).json()
      return t.call({
        method: 'POST',
        url: '/auth/2fa/verify',
        payload: {
          challengeToken: challenge.challengeToken,
          code: '654321',
          deviceName: 'Mac',
        },
      })
    }
    const first = await verify()
    const second = await verify()
    expect(first.statusCode).toBe(200)
    expect(second.statusCode).toBe(401)
    expect(second.json().code).toBe('invalid_code')
  })

  it('2fa/verify aceita código de recuperação e exige exatamente um dos dois', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const { enable } = await enableTwoFactor(accessToken)
    const challengeToken = (await login()).json().challengeToken
    const both = await t.call({
      method: 'POST',
      url: '/auth/2fa/verify',
      payload: {
        challengeToken,
        code: '654321',
        recoveryCode: 'rc01-aaaa',
        deviceName: 'Mac',
      },
    })
    const neither = await t.call({
      method: 'POST',
      url: '/auth/2fa/verify',
      payload: { challengeToken, deviceName: 'Mac' },
    })
    const recovery = await t.call({
      method: 'POST',
      url: '/auth/2fa/verify',
      payload: {
        challengeToken,
        recoveryCode: ` ${enable.json().recoveryCodes[0].toUpperCase()} `,
        deviceName: 'Mac',
      },
    })
    expect(both.statusCode).toBe(422)
    expect(neither.statusCode).toBe(422)
    expect(recovery.statusCode).toBe(200)
  })

  it('2fa/verify: 21ª tentativa do mesmo IP em 15 min → 429', async () => {
    t = await buildTestApp()
    let last = 0
    for (let index = 0; index < 21; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/2fa/verify',
        payload: { challengeToken: 'nada', code: '000000', deviceName: 'Mac' },
      })
      last = response.statusCode
    }
    expect(last).toBe(429)
  })

  it('2fa/setup 6ª tentativa com senha errada em 15 min → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/2fa/setup',
        token: accessToken,
        payload: { currentPassword: 'errada-errada' },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
  })

  it('2fa/disable 6ª tentativa com senha errada em 15 min → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/2fa/disable',
        token: accessToken,
        payload: { currentPassword: 'errada-errada', code: '654321' },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429])
  })

  it('2fa/enable 6ª tentativa com código errado em 15 min → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await t.call({
      method: 'POST',
      url: '/auth/2fa/setup',
      token: accessToken,
      payload: { currentPassword: PASSWORD },
    })
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/2fa/enable',
        token: accessToken,
        payload: { code: '654321' },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses.slice(0, 5)).not.toContain(429)
    expect(statuses[5]).toBe(429)
  })

  it('2fa/recovery-codes 6ª tentativa com código errado em 15 min → 429', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await t.call({
        method: 'POST',
        url: '/auth/2fa/recovery-codes',
        token: accessToken,
        payload: { code: '654321' },
      })
      statuses.push(response.statusCode)
    }
    expect(statuses.slice(0, 5)).not.toContain(429)
    expect(statuses[5]).toBe(429)
  })

  it('recovery-codes gera 10 novos códigos', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const response = await t.call({
      method: 'POST',
      url: '/auth/2fa/recovery-codes',
      token: accessToken,
      payload: { code: '654321' },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().recoveryCodes).toHaveLength(10)
  })

  it('GET /me informa duas etapas ligadas e os códigos de recuperação que restam', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const me = () => t.call({ method: 'GET', url: '/me', token: accessToken })
    const ligado = await me()
    await t.call({
      method: 'POST',
      url: '/auth/2fa/disable',
      token: accessToken,
      payload: { currentPassword: PASSWORD, code: '654321' },
    })
    const desligado = await me()
    expect(ligado.json().twoFactor).toEqual({
      enabled: true,
      recoveryCodesLeft: 10,
    })
    expect(desligado.json().twoFactor).toEqual({
      enabled: false,
      recoveryCodesLeft: 0,
    })
  })

  it('disable desliga as duas etapas e o login volta a dar tokens', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
    })
    await enableTwoFactor(accessToken)
    const disabled = await t.call({
      method: 'POST',
      url: '/auth/2fa/disable',
      token: accessToken,
      payload: { currentPassword: PASSWORD, code: '654321' },
    })
    const again = await login()
    expect(disabled.statusCode).toBe(204)
    expect(again.json()).toMatchObject({ accessToken: expect.any(String) })
  })

  it('(rev.) nenhuma resposta contém secretEncrypted nem hashes de código; secret só aparece no setup', async () => {
    t = await buildTestApp()
    const { accessToken } = await signUpAndLogin(t, {
      email: 'ana@exemplo.com',
      verify: true,
    })
    await enableTwoFactor(accessToken)
    const challenge = (await login()).json()
    await t.call({
      method: 'POST',
      url: '/auth/2fa/verify',
      payload: {
        challengeToken: challenge.challengeToken,
        code: '654321',
        deviceName: 'Mac',
      },
    })
    await t.call({
      method: 'POST',
      url: '/auth/login/code/request',
      payload: { email: 'ana@exemplo.com', deviceName: 'Mac' },
    })
    await t.call({ method: 'GET', url: '/me', token: accessToken })
    await t.call({ method: 'GET', url: '/auth/sessions', token: accessToken })
    const pairing = await t.call({
      method: 'POST',
      url: '/auth/pairing',
      token: accessToken,
    })
    await t.call({
      method: 'POST',
      url: '/auth/pairing/redeem',
      payload: { code: pairing.json().code, deviceName: 'iPhone' },
    })

    const withSecret = t.responses.filter((response) =>
      response.body.includes('"secret"'),
    )
    expect(withSecret).toHaveLength(1)
    expect(withSecret[0]!.json().otpauthUri).toBeDefined()
    for (const response of t.responses) {
      for (const field of FORBIDDEN_FIELDS) {
        expect(response.body).not.toContain(field)
      }
      expect(response.body).not.toContain('hashed:')
      expect(response.body).not.toContain('digest:')
    }
  })
})
