import { describe, expect, it, vi } from 'vitest'

import type { AuthEmailSender } from '@capricorn/auth'

import { BackgroundAuthEmailSender } from './background-auth-email-sender.adapter.js'

/** Remetente cujo envio só termina quando o teste manda (`settle`). */
function pendingSender() {
  const calls: { method: string; to: string }[] = []
  let settle: (error?: Error) => void = () => {}
  const pending = new Promise<void>((resolve, reject) => {
    settle = (error) => (error ? reject(error) : resolve())
  })
  const record =
    (method: string) =>
    (to: string): Promise<void> => {
      calls.push({ method, to })
      return pending
    }
  const inner: AuthEmailSender = {
    sendEmailVerification: record('sendEmailVerification'),
    sendPasswordReset: record('sendPasswordReset'),
    sendPasswordChanged: record('sendPasswordChanged'),
    sendAccountAlreadyExists: record('sendAccountAlreadyExists'),
    sendInvite: record('sendInvite'),
    sendDevicePaired: record('sendDevicePaired'),
    sendLoginCode: record('sendLoginCode'),
    sendTwoFactorEnabled: record('sendTwoFactorEnabled'),
    sendTwoFactorDisabled: record('sendTwoFactorDisabled'),
    sendRecoveryCodeUsed: record('sendRecoveryCodeUsed'),
  }
  return { inner, calls, settle: (error?: Error) => settle(error) }
}

const TOKEN = { name: 'Ana', token: 't' }

/** Os quatro e-mails dos fluxos públicos em que a resposta não pode revelar a conta. */
const DEFERRED = [
  (s: AuthEmailSender) => s.sendEmailVerification('a@x.com', TOKEN),
  (s: AuthEmailSender) => s.sendAccountAlreadyExists('a@x.com', { name: 'A' }),
  (s: AuthEmailSender) => s.sendPasswordReset('a@x.com', TOKEN),
  (s: AuthEmailSender) =>
    s.sendLoginCode('a@x.com', { name: 'A', code: '1', deviceName: 'Mac' }),
]

const AWAITED = [
  (s: AuthEmailSender) => s.sendPasswordChanged('a@x.com', { name: 'A' }),
  (s: AuthEmailSender) =>
    s.sendInvite('a@x.com', {
      inviterName: 'B',
      companyName: 'Acme',
      role: 'member',
      token: 't',
    }),
  (s: AuthEmailSender) =>
    s.sendDevicePaired('a@x.com', { name: 'A', deviceName: 'iPhone' }),
  (s: AuthEmailSender) => s.sendTwoFactorEnabled('a@x.com', { name: 'A' }),
  (s: AuthEmailSender) => s.sendTwoFactorDisabled('a@x.com', { name: 'A' }),
  (s: AuthEmailSender) =>
    s.sendRecoveryCodeUsed('a@x.com', { name: 'A', remaining: 3 }),
]

async function isSettled(promise: Promise<void>): Promise<boolean> {
  const marker = Symbol('pending')
  const winner = await Promise.race([
    promise.then(() => 'settled'),
    new Promise((resolve) => setTimeout(() => resolve(marker), 0)),
  ])
  return winner !== marker
}

describe('BackgroundAuthEmailSender', () => {
  it.each(DEFERRED.map((send, i) => [i, send] as const))(
    'e-mail %i de fluxo público resolve sem esperar o provedor',
    async (_, send) => {
      const { inner, calls, settle } = pendingSender()
      const sender = new BackgroundAuthEmailSender(inner, { onError: vi.fn() })

      const result = send(sender)

      expect(await isSettled(result)).toBe(true)
      expect(calls).toHaveLength(1)
      settle()
    },
  )

  it('falha do provedor num e-mail em segundo plano não rejeita: vai para onError', async () => {
    const { inner, settle } = pendingSender()
    const onError = vi.fn()
    const sender = new BackgroundAuthEmailSender(inner, { onError })

    await sender.sendPasswordReset('a@x.com', TOKEN)
    settle(new Error('resend fora do ar'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(onError).toHaveBeenCalledWith(
      'sendPasswordReset',
      new Error('resend fora do ar'),
    )
  })

  it.each(AWAITED.map((send, i) => [i, send] as const))(
    'e-mail %i fora dos fluxos públicos continua esperando o envio',
    async (_, send) => {
      const { inner, calls, settle } = pendingSender()
      const sender = new BackgroundAuthEmailSender(inner, { onError: vi.fn() })

      const result = send(sender)

      expect(await isSettled(result)).toBe(false)
      expect(calls).toHaveLength(1)
      settle()
      await expect(result).resolves.toBeUndefined()
    },
  )
})
