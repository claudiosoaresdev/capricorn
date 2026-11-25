import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { TwoFactorSection } from './two-factor-section'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => (
    <div data-testid="qr">{value}</div>
  ),
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const post = vi.mocked(api.post)

const codes = [
  'k7qm-2x9d',
  'p3ra-8vn4',
  'w9ze-c4tj',
  'h2ub-6ksy',
  'm5ld-q8wf',
  'x4gn-r7pe',
  't8vc-3hqa',
  'b6js-y2mz',
  'e3fk-9nwu',
  'a7ty-5pdr',
]

// input-otp (CodeInput) usa elementFromPoint, que o jsdom não tem
document.elementFromPoint = () => null

function typeCode(container: HTMLElement, code: string) {
  const input = within(container).getByLabelText('Código do app')
  fireEvent.change(input, { target: { value: code } })
}

describe('TwoFactorSection', () => {
  beforeEach(() => {
    post.mockReset()
    toast.success.mockReset()
  })

  it('sem como saber o estado, mostra as três ações', () => {
    renderWithProviders(<TwoFactorSection />)
    expect(screen.getByText('Estado desconhecido')).toBeDefined()
    for (const name of [
      'Ligar',
      'Gerar novos códigos de recuperação',
      'Desligar',
    ]) {
      expect(screen.getByRole('button', { name })).toBeDefined()
    }
  })

  it('ligar: senha → QR e chave → código → 10 códigos → concluir', async () => {
    post
      .mockResolvedValueOnce({
        data: {
          otpauthUri: 'otpauth://totp/Capricorn:ana?secret=JBSWY3DPEHPK3PXP',
          secret: 'JBSWY3DPEHPK3PXP',
        },
      })
      .mockResolvedValueOnce({ data: { recoveryCodes: codes } })
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))

    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Passo 1 de 2')).toBeDefined()
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    expect(await within(dialog).findByTestId('qr')).toBeDefined()
    expect(within(dialog).getByTestId('qr').textContent).toContain('otpauth://')
    expect(within(dialog).getByText('JBSW Y3DP EHPK 3PXP')).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/2fa/setup', {
      currentPassword: 'minha senha',
    })

    typeCode(dialog, '123456')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirmar código' }),
    )

    dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Passo 2 de 2')).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/2fa/enable', { code: '123456' })
    const list = within(dialog).getByRole('list', {
      name: 'Códigos de recuperação',
    })
    expect(within(list).getAllByRole('listitem')).toHaveLength(10)

    const done = within(dialog).getByRole('button', { name: 'Concluir' })
    expect((done as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(
      within(dialog).getByRole('checkbox', {
        name: 'Guardei os códigos num lugar seguro.',
      }),
    )
    fireEvent.click(done)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(toast.success).toHaveBeenCalledWith(
      'Verificação em duas etapas ligada.',
    )
    expect(screen.getByText('Ligada')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Ligar' })).toBeNull()
  })

  it('senha errada no passo 1: erro no campo', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_credentials'))
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'errada' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    expect(
      await within(dialog).findByText('Senha atual incorreta.'),
    ).toBeDefined()
  })

  it('já ligada (403 no setup): avisa e passa a mostrar "Ligada"', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    expect(
      await within(dialog).findByText(
        'A verificação em duas etapas já está ligada.',
      ),
    ).toBeDefined()
    expect(screen.getByText('Ligada')).toBeDefined()
  })

  it('código errado no passo 1: "Código inválido." e continua no passo', async () => {
    post
      .mockResolvedValueOnce({
        data: { otpauthUri: 'otpauth://x', secret: 'AAAA' },
      })
      .mockRejectedValueOnce(apiError(401, 'invalid_code'))
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Ligar' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))
    await within(dialog).findByTestId('qr')
    typeCode(dialog, '000000')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirmar código' }),
    )

    expect(await within(dialog).findByText('Código inválido.')).toBeDefined()
    expect(within(dialog).getByTestId('qr')).toBeDefined()
  })

  it('novos códigos: pede o código do app e mostra os novos', async () => {
    post.mockResolvedValueOnce({ data: { recoveryCodes: codes } })
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Gerar novos códigos de recuperação',
      }),
    )
    const dialog = await screen.findByRole('dialog')
    typeCode(dialog, '654321')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Gerar códigos' }),
    )

    expect(
      await within(dialog).findByText('Novos códigos de recuperação'),
    ).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/2fa/recovery-codes', {
      code: '654321',
    })
    expect(within(dialog).getByText('k7qm-2x9d')).toBeDefined()
  })

  it('desligar: senha + código; sucesso mostra "Desligada"', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText('Desligar a verificação em duas etapas?'),
    ).toBeDefined()
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    typeCode(dialog, '111111')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desligar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(post).toHaveBeenCalledWith('/auth/2fa/disable', {
      currentPassword: 'minha senha',
      code: '111111',
    })
    expect(toast.success).toHaveBeenCalledWith(
      'Verificação em duas etapas desligada.',
    )
    expect(screen.getByText('Desligada')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Ligar' })).toBeDefined()
  })

  it('desligar sem estar ligada (403): avisa e mostra "Desligada"', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    typeCode(dialog, '111111')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desligar' }))

    expect(
      await within(dialog).findByText(
        'A verificação em duas etapas não está ligada.',
      ),
    ).toBeDefined()
    expect(screen.getByText('Desligada')).toBeDefined()
  })

  it('desligar com código errado: erro no campo do código', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    renderWithProviders(<TwoFactorSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Desligar' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Senha atual'), {
      target: { value: 'minha senha' },
    })
    typeCode(dialog, '111111')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desligar' }))

    expect(await within(dialog).findByText('Código inválido.')).toBeDefined()
  })
})
