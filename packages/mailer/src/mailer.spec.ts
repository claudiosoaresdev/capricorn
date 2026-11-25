import { describe, expect, it } from 'vitest'

import { createMailer } from './mailer.ts'
import { InMemoryTransport } from './transports/in-memory.transport.ts'

describe('createMailer', () => {
  it('renderiza e entrega com o remetente', async () => {
    const transport = new InMemoryTransport()
    const mailer = createMailer({
      transport,
      from: 'Capricorn <nao-responda@capricorn.app>',
    })

    const result = await mailer.send({
      to: 'ana@exemplo.com',
      template: 'password-changed',
      data: { name: 'Ana' },
    })

    expect(result.id).toBe('1')
    expect(transport.sent).toHaveLength(1)
    expect(transport.sent[0]).toMatchObject({
      from: 'Capricorn <nao-responda@capricorn.app>',
      to: 'ana@exemplo.com',
      subject: 'Sua senha foi alterada',
    })
    expect(transport.sent[0]?.html).toContain('Ana')
  })

  it('numera as entregas em sequência', async () => {
    const transport = new InMemoryTransport()
    const mailer = createMailer({ transport, from: 'a@b.c' })
    const data = { name: 'Ana' }
    await mailer.send({ to: 'x@y.z', template: 'two-factor-enabled', data })
    const second = await mailer.send({
      to: 'x@y.z',
      template: 'two-factor-disabled',
      data,
    })
    expect(second.id).toBe('2')
  })
})
