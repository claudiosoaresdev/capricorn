import type { FastifyRequest } from 'fastify'
import { describe, expect, it } from 'vitest'

import { redactUrl, requestLogSerializer } from './log-serializers.js'

describe('redactUrl', () => {
  it('troca o valor de token e code por [redacted]', () => {
    expect(redactUrl('/invites/preview?token=abc123')).toBe(
      '/invites/preview?token=%5Bredacted%5D',
    )
    expect(redactUrl('/x?a=1&code=999999&b=2')).toBe(
      '/x?a=1&code=%5Bredacted%5D&b=2',
    )
  })

  it('redige todas as ocorrências e ignora maiúsculas no nome', () => {
    expect(redactUrl('/x?token=a&Token=b&TOKEN=c')).toBe(
      '/x?token=%5Bredacted%5D&Token=%5Bredacted%5D&TOKEN=%5Bredacted%5D',
    )
  })

  it('não mexe em URL sem query ou sem parâmetro sensível', () => {
    expect(redactUrl('/health')).toBe('/health')
    expect(redactUrl('/auth/sessions?scope=others')).toBe(
      '/auth/sessions?scope=others',
    )
  })

  it('parâmetro sem valor continua sem valor', () => {
    expect(redactUrl('/x?token')).toBe('/x?token')
  })
})

describe('requestLogSerializer', () => {
  it('registra método, URL redigida e origem, sem o token', () => {
    const logged = requestLogSerializer({
      method: 'GET',
      url: '/anything?token=segredo&page=2',
      headers: { host: 'api.local' },
      ip: '10.0.0.1',
      socket: { remotePort: 4444 },
    } as unknown as FastifyRequest)
    expect(logged).toEqual({
      method: 'GET',
      url: '/anything?token=%5Bredacted%5D&page=2',
      host: 'api.local',
      remoteAddress: '10.0.0.1',
      remotePort: 4444,
    })
    expect(JSON.stringify(logged)).not.toContain('segredo')
  })
})
