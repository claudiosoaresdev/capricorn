import { describe, expect, it, vi } from 'vitest'

import type { Mailer, MailMessage } from '@capricorn/mailer'

import { MailerAuthEmailSender } from './mailer-auth-email-sender.adapter.js'

function recordingMailer(previewUrl?: string) {
  const sent: MailMessage[] = []
  const mailer: Mailer = {
    async send(message) {
      sent.push(message as MailMessage)
      return previewUrl ? { id: '1', previewUrl } : { id: '1' }
    },
  }
  return { mailer, sent }
}

const NOW = new Date('2026-11-25T17:32:00.000Z')

function setup(options: { appUrl?: string; previewUrl?: string } = {}) {
  const { mailer, sent } = recordingMailer(options.previewUrl)
  const onSent = vi.fn()
  const sender = new MailerAuthEmailSender(
    mailer,
    options.appUrl ?? 'https://capricorn.app',
    { now: () => NOW, onSent },
  )
  return { sender, sent, onSent }
}

describe('MailerAuthEmailSender', () => {
  it('confirmação de e-mail aponta para /confirm-email com o token', async () => {
    const { sender, sent } = setup()
    await sender.sendEmailVerification('ana@exemplo.com', {
      name: 'Ana',
      token: 'abc',
    })
    expect(sent).toEqual([
      {
        to: 'ana@exemplo.com',
        template: 'email-verification',
        data: {
          name: 'Ana',
          url: 'https://capricorn.app/confirm-email?token=abc',
        },
      },
    ])
  })

  it('redefinição de senha aponta para /reset-password', async () => {
    const { sender, sent } = setup()
    await sender.sendPasswordReset('ana@exemplo.com', {
      name: 'Ana',
      token: 'r1',
    })
    expect(sent[0]).toMatchObject({
      template: 'password-reset',
      data: {
        name: 'Ana',
        url: 'https://capricorn.app/reset-password?token=r1',
      },
    })
  })

  it('convite aponta para /invites com empresa, papel e quem convidou', async () => {
    const { sender, sent } = setup()
    await sender.sendInvite('bia@exemplo.com', {
      inviterName: 'Ana',
      companyName: 'Acme',
      role: 'admin',
      token: 'i1',
    })
    expect(sent[0]).toEqual({
      to: 'bia@exemplo.com',
      template: 'invite',
      data: {
        inviterName: 'Ana',
        companyName: 'Acme',
        role: 'admin',
        url: 'https://capricorn.app/invites?token=i1',
      },
    })
  })

  it('codifica o token na URL e ignora a barra final do APP_URL', async () => {
    const { sender, sent } = setup({ appUrl: 'https://capricorn.app/' })
    await sender.sendEmailVerification('ana@exemplo.com', {
      name: 'Ana',
      token: 'a+b/c=',
    })
    expect(sent[0]?.data).toMatchObject({
      url: 'https://capricorn.app/confirm-email?token=a%2Bb%2Fc%3D',
    })
  })

  it('"você já tem conta" leva links de entrar e de esqueci a senha', async () => {
    const { sender, sent } = setup()
    await sender.sendAccountAlreadyExists('ana@exemplo.com', { name: 'Ana' })
    expect(sent[0]).toMatchObject({
      template: 'account-already-exists',
      data: {
        name: 'Ana',
        loginUrl: 'https://capricorn.app/sign-in',
        resetUrl: 'https://capricorn.app/forgot-password',
      },
    })
  })

  it('código de login leva o código, o aparelho e a hora do pedido (horário de Brasília)', async () => {
    const { sender, sent } = setup()
    await sender.sendLoginCode('ana@exemplo.com', {
      name: 'Ana',
      code: '482913',
      deviceName: 'MacBook da Ana',
    })
    expect(sent[0]).toEqual({
      to: 'ana@exemplo.com',
      template: 'login-code',
      data: {
        name: 'Ana',
        code: '482913',
        deviceName: 'MacBook da Ana',
        requestedAt: '14:32',
      },
    })
  })

  it.each([
    ['sendPasswordChanged', 'password-changed'],
    ['sendTwoFactorEnabled', 'two-factor-enabled'],
    ['sendTwoFactorDisabled', 'two-factor-disabled'],
  ] as const)('%s usa o modelo %s, sem links', async (method, template) => {
    const { sender, sent } = setup()
    await sender[method]('ana@exemplo.com', { name: 'Ana' })
    expect(sent[0]).toEqual({
      to: 'ana@exemplo.com',
      template,
      data: { name: 'Ana' },
    })
  })

  it('celular pareado leva o nome do aparelho', async () => {
    const { sender, sent } = setup()
    await sender.sendDevicePaired('ana@exemplo.com', {
      name: 'Ana',
      deviceName: 'iPhone da Ana',
    })
    expect(sent[0]).toMatchObject({
      template: 'device-paired',
      data: { name: 'Ana', deviceName: 'iPhone da Ana' },
    })
  })

  it('código de recuperação usado leva quantos restam', async () => {
    const { sender, sent } = setup()
    await sender.sendRecoveryCodeUsed('ana@exemplo.com', {
      name: 'Ana',
      remaining: 9,
    })
    expect(sent[0]).toMatchObject({
      template: 'recovery-code-used',
      data: { name: 'Ana', remaining: 9 },
    })
  })

  it('avisa cada envio com o modelo e a previewUrl (sem o destinatário)', async () => {
    const { sender, onSent } = setup({
      previewUrl: 'https://ethereal.email/message/x',
    })
    await sender.sendPasswordChanged('ana@exemplo.com', { name: 'Ana' })
    expect(onSent).toHaveBeenCalledWith({
      template: 'password-changed',
      id: '1',
      previewUrl: 'https://ethereal.email/message/x',
    })
  })

  it('sem opções usa o relógio do sistema e não avisa ninguém', async () => {
    vi.useFakeTimers({ now: NOW })
    try {
      const { mailer, sent } = recordingMailer()
      const sender = new MailerAuthEmailSender(mailer, 'https://capricorn.app')
      await sender.sendLoginCode('ana@exemplo.com', {
        name: 'Ana',
        code: '000001',
        deviceName: 'Mac',
      })
      expect(sent[0]?.data).toMatchObject({ requestedAt: '14:32' })
    } finally {
      vi.useRealTimers()
    }
  })
})
