import { describe, expect, it } from 'vitest'

import type { TemplateData, TemplateName } from '../types.ts'
import { renderTemplate, TEMPLATE_NAMES } from './render.ts'

const SAMPLES: { [T in TemplateName]: TemplateData[T] } = {
  'email-verification': {
    name: 'Ana',
    url: 'https://x/confirm-email?token=abc',
  },
  'password-reset': { name: 'Ana', url: 'https://x/reset-password?token=abc' },
  'password-changed': { name: 'Ana' },
  'account-already-exists': {
    name: 'Ana',
    loginUrl: 'https://x/sign-in',
    resetUrl: 'https://x/forgot-password',
  },
  invite: {
    inviterName: 'Claudio Soares',
    companyName: 'Capricorn Labs',
    role: 'member',
    url: 'https://x/invites?token=abc',
  },
  'device-paired': { name: 'Ana', deviceName: 'iPhone de Ana' },
  'login-code': {
    name: 'Ana',
    code: '482913',
    requestedAt: '18h40',
    deviceName: 'MacBook da Ana',
  },
  'two-factor-enabled': { name: 'Ana' },
  'two-factor-disabled': { name: 'Ana' },
  'recovery-code-used': { name: 'Ana', remaining: 8 },
}

const render = <T extends TemplateName>(name: T) =>
  renderTemplate(name, SAMPLES[name])

describe('renderTemplate', () => {
  it.each(TEMPLATE_NAMES)(
    'renderiza %s com assunto, html e texto não vazios',
    async (name) => {
      const email = await render(name)
      expect(email.subject.length).toBeGreaterThan(0)
      expect(email.html.length).toBeGreaterThan(0)
      expect(email.text.length).toBeGreaterThan(0)
    },
  )

  it('usa os assuntos fixos em pt-BR', async () => {
    const subjects = await Promise.all(
      TEMPLATE_NAMES.map(async (name) => (await render(name)).subject),
    )
    expect(subjects).toEqual([
      'Confirme seu e-mail',
      'Redefina sua senha',
      'Sua senha foi alterada',
      'Você já tem uma conta no Capricorn',
      'Claudio Soares convidou você para Capricorn Labs',
      'Novo celular conectado',
      'Seu código para entrar',
      'Verificação em duas etapas ativada',
      'Verificação em duas etapas desativada',
      'Código de recuperação usado',
    ])
  })

  it('link aparece no html e no texto', async () => {
    const url = 'https://x/reset-password?token=abc'
    const email = await renderTemplate('password-reset', { name: 'Ana', url })
    expect(email.html).toContain(url)
    expect(email.text).toContain(url)
  })

  it('os dois links de account-already-exists aparecem', async () => {
    const email = await render('account-already-exists')
    expect(email.text).toContain('https://x/sign-in')
    expect(email.text).toContain('https://x/forgot-password')
  })

  it('escapa html dos dados', async () => {
    const email = await renderTemplate('password-changed', { name: '<b>' })
    expect(email.html).toContain('&lt;b&gt;')
    expect(email.html).not.toContain('<b>')
  })

  it('convite diz o papel em pt-BR', async () => {
    const base = SAMPLES.invite
    const admin = await renderTemplate('invite', { ...base, role: 'admin' })
    const member = await renderTemplate('invite', { ...base, role: 'member' })
    expect(admin.text).toContain('Admin')
    expect(member.text).toContain('Membro')
  })

  it('login-code mostra o código em destaque e não tem link', async () => {
    const email = await render('login-code')
    expect(email.html).toContain('482 913')
    expect(email.text).toContain('482 913')
    expect(email.html).not.toContain('href=')
  })

  it('recovery-code-used diz quantos restam', async () => {
    const email = await render('recovery-code-used')
    expect(email.text).toContain('8')
  })

  it('html cabe em 375 px', async () => {
    for (const name of TEMPLATE_NAMES) {
      const { html } = await render(name)
      expect(html).toContain('max-width:600px')
      const widths = [...html.matchAll(/(?<![-\w])width:(\d+)px/g)].map((m) =>
        Number(m[1]),
      )
      expect(widths.every((w) => w <= 375)).toBe(true)
    }
  })
})
