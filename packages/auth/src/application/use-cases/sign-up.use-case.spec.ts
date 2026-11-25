import { describe, expect, it, vi } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { SignUp } from './sign-up.use-case.ts'

function setup() {
  const deps = createInMemoryAuthDeps()
  return { deps, useCase: new SignUp(deps) }
}

const input = { name: 'Ana', email: 'ana@x.com', password: 'senha-muito-longa' }

describe('SignUp', () => {
  it('cria usuário não confirmado e envia o link', async () => {
    const { deps, useCase } = setup()

    await useCase.execute(input)

    const user = await deps.users.findByEmail('ana@x.com')
    expect(user?.emailVerifiedAt).toBeNull()
    expect(user?.passwordHash).toBe('hashed:senha-muito-longa')
    expect(deps.email.sent).toHaveLength(1)
    expect(deps.email.sent[0]).toMatchObject({
      kind: 'email_verification',
      to: 'ana@x.com',
      data: { name: 'Ana', token: 'token-1' },
    })
  })

  it('guarda só o hash do token', async () => {
    const { deps, useCase } = setup()

    await useCase.execute(input)

    expect(await deps.verificationTokens.findByHash('token-1')).toBeNull()
    const stored = await deps.verificationTokens.findByHash('digest:token-1')
    expect(stored).toMatchObject({
      purpose: 'email_verification',
      expiresAt: new Date('2026-01-02T00:00:00.000Z'),
      usedAt: null,
    })
  })

  it('normaliza o e-mail', async () => {
    const { deps, useCase } = setup()

    await useCase.execute({ ...input, email: ' Ana@X.com ' })

    expect([...deps.users.items.values()][0]?.email).toBe('ana@x.com')
    expect(deps.email.sent[0]?.to).toBe('ana@x.com')
  })

  it('e-mail existente não cria nem lança; avisa o dono do endereço', async () => {
    const { deps, useCase } = setup()
    await useCase.execute(input)

    await expect(
      useCase.execute({ ...input, name: 'Outra', email: 'ANA@x.com' }),
    ).resolves.toBeUndefined()

    expect(deps.users.items.size).toBe(1)
    expect(deps.email.sent).toHaveLength(2)
    expect(deps.email.sent[1]).toMatchObject({
      kind: 'account_already_exists',
      to: 'ana@x.com',
      data: { name: 'Ana' },
    })
  })

  it('recusa senha fraca', async () => {
    const { deps, useCase } = setup()

    await expect(
      useCase.execute({ ...input, password: 'curta' }),
    ).rejects.toMatchObject({ code: 'weak_password' })
    expect(deps.users.items.size).toBe(0)
  })

  it('audita auth.signup', async () => {
    const { deps, useCase } = setup()

    await useCase.execute(input)

    expect(deps.audit.events).toEqual([
      expect.objectContaining({
        action: 'auth.signup',
        actorType: 'person',
        actorId: 'id-1',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
      }),
    ])
  })

  it('cadastro concorrente: create falha e a conta já existe -> avisa, sem token nem audit', async () => {
    const { deps, useCase } = setup()
    const original = deps.users.create.bind(deps.users)
    deps.users.create = async (user) => {
      await original({ ...user, id: 'outro', name: 'Vencedora' })
      throw new Error('unique constraint')
    }

    await expect(useCase.execute(input)).resolves.toBeUndefined()

    expect(deps.email.sent).toHaveLength(1)
    expect(deps.email.sent[0]).toMatchObject({
      kind: 'account_already_exists',
      to: 'ana@x.com',
      data: { name: 'Vencedora' },
    })
    expect(deps.verificationTokens.items.size).toBe(0)
    expect(deps.audit.events).toHaveLength(0)
  })

  it('create falha sem a conta existir: repropaga o erro', async () => {
    const { deps, useCase } = setup()
    deps.users.create = () => Promise.reject(new Error('banco fora'))

    await expect(useCase.execute(input)).rejects.toThrow('banco fora')
    expect(deps.email.sent).toHaveLength(0)
  })

  it('e-mail existente gasta um hash da senha, como o cadastro novo (tempo não revela a conta)', async () => {
    const { deps, useCase } = setup()
    await useCase.execute(input)
    const hash = vi.spyOn(deps.passwords, 'hash')

    await useCase.execute({ ...input, password: 'outra-senha-longa' })

    expect(hash).toHaveBeenCalledExactlyOnceWith('outra-senha-longa')
  })
})
