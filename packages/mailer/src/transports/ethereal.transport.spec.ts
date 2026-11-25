import { describe, expect, it, vi } from 'vitest'

import {
  createEtherealTransport,
  EtherealTransport,
} from './ethereal.transport.ts'

const input = {
  from: 'Capricorn <no-reply@capricorn.app>',
  to: 'ana@exemplo.com',
  subject: 'Olá',
  html: '<p>Olá</p>',
  text: 'Olá',
}

describe('EtherealTransport', () => {
  it('devolve id e previewUrl', async () => {
    const info = { messageId: '<m1@ethereal.email>' }
    const sendMail = vi.fn().mockResolvedValue(info)
    const getPreviewUrl = vi
      .fn()
      .mockReturnValue('https://ethereal.email/message/1')
    const transport = new EtherealTransport({
      transporter: { sendMail },
      getPreviewUrl,
    })

    await expect(transport.deliver(input)).resolves.toEqual({
      id: '<m1@ethereal.email>',
      previewUrl: 'https://ethereal.email/message/1',
    })
    expect(sendMail).toHaveBeenCalledWith(input)
    expect(getPreviewUrl).toHaveBeenCalledWith(info)
  })

  it('omite previewUrl quando não há link de visualização', async () => {
    const transport = new EtherealTransport({
      transporter: { sendMail: vi.fn().mockResolvedValue({ messageId: 'm' }) },
      getPreviewUrl: () => false,
    })

    await expect(transport.deliver(input)).resolves.toEqual({ id: 'm' })
  })
})

describe('createEtherealTransport', () => {
  const makeDeps = () => {
    const transporter = { sendMail: vi.fn() }
    return {
      transporter,
      deps: {
        createTestAccount: vi.fn().mockResolvedValue({
          user: 'novo@ethereal.email',
          pass: 'senha-nova',
        }),
        createTransport: vi.fn().mockReturnValue(transporter),
        getTestMessageUrl: vi.fn().mockReturnValue(false),
      },
    }
  }

  it('usa as credenciais informadas, sem criar conta de teste', async () => {
    const { deps, transporter } = makeDeps()

    const transport = await createEtherealTransport(
      { user: 'u', pass: 'p' },
      deps as never,
    )

    expect(transport).toBeInstanceOf(EtherealTransport)
    expect(deps.createTestAccount).not.toHaveBeenCalled()
    expect(deps.createTransport).toHaveBeenCalledWith({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: { user: 'u', pass: 'p' },
    })
    transporter.sendMail.mockResolvedValue({ messageId: 'm' })
    await transport.deliver(input)
    expect(deps.getTestMessageUrl).toHaveBeenCalledWith({ messageId: 'm' })
  })

  it('cria uma conta de teste quando não há credenciais', async () => {
    const { deps } = makeDeps()

    await createEtherealTransport(undefined, deps as never)

    expect(deps.createTestAccount).toHaveBeenCalledOnce()
    expect(deps.createTransport).toHaveBeenCalledWith({
      host: 'smtp.ethereal.email',
      port: 587,
      auth: { user: 'novo@ethereal.email', pass: 'senha-nova' },
    })
  })

  it('usa o nodemailer por padrão (sem rede ao só criar o transporte)', async () => {
    const transport = await createEtherealTransport({ user: 'u', pass: 'p' })

    expect(transport).toBeInstanceOf(EtherealTransport)
  })
})
