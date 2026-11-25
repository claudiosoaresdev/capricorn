import { describe, expect, it, vi } from 'vitest'

import { createTransport } from './create-transport.ts'
import { EtherealTransport } from './transports/ethereal.transport.ts'
import { InMemoryTransport } from './transports/in-memory.transport.ts'
import { ResendTransport } from './transports/resend.transport.ts'
import type { MailTransport } from './types.ts'

const fake: MailTransport = { deliver: vi.fn() }

describe('createTransport', () => {
  it('memory devolve InMemoryTransport', async () => {
    await expect(createTransport({ kind: 'memory' })).resolves.toBeInstanceOf(
      InMemoryTransport,
    )
  })

  it('resend repassa a chave à fábrica', async () => {
    const resend = vi.fn().mockReturnValue(fake)
    const ethereal = vi.fn()

    await expect(
      createTransport(
        { kind: 'resend', apiKey: 're_key' },
        { resend, ethereal },
      ),
    ).resolves.toBe(fake)
    expect(resend).toHaveBeenCalledWith('re_key')
    expect(ethereal).not.toHaveBeenCalled()
  })

  it('ethereal repassa as credenciais quando user e pass existem', async () => {
    const ethereal = vi.fn().mockResolvedValue(fake)

    await createTransport(
      { kind: 'ethereal', user: 'u', pass: 'p' },
      { resend: vi.fn(), ethereal },
    )

    expect(ethereal).toHaveBeenCalledWith({ user: 'u', pass: 'p' })
  })

  it('ethereal sem credenciais completas deixa a fábrica criar a conta', async () => {
    const ethereal = vi.fn().mockResolvedValue(fake)

    await createTransport(
      { kind: 'ethereal', user: 'u' },
      { resend: vi.fn(), ethereal },
    )

    expect(ethereal).toHaveBeenCalledWith(undefined)
  })

  it('fábricas padrão: resend e ethereal com credenciais (sem rede)', async () => {
    await expect(
      createTransport({ kind: 'resend', apiKey: 're_key' }),
    ).resolves.toBeInstanceOf(ResendTransport)
    await expect(
      createTransport({ kind: 'ethereal', user: 'u', pass: 'p' }),
    ).resolves.toBeInstanceOf(EtherealTransport)
  })
})
