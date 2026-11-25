import { describe, expect, it, vi } from 'vitest'

import { ResendTransport } from './resend.transport.ts'

const input = {
  from: 'Capricorn <no-reply@capricorn.app>',
  to: 'ana@exemplo.com',
  subject: 'Olá',
  html: '<p>Olá</p>',
  text: 'Olá',
}

describe('ResendTransport', () => {
  it('envia from/to/subject/html/text e devolve o id', async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ data: { id: 're_1' }, error: null })
    const transport = new ResendTransport({ emails: { send } } as never)

    await expect(transport.deliver(input)).resolves.toEqual({ id: 're_1' })
    expect(send).toHaveBeenCalledWith(input)
  })

  it('lança quando a API devolve error', async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: 'x' } })
    const transport = new ResendTransport({ emails: { send } } as never)

    await expect(transport.deliver(input)).rejects.toThrow('x')
  })
})
