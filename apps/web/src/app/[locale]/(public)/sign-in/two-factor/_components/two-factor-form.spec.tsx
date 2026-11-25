import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { verifyTwoFactor } from '@/services/auth.service'
import { useUiStore } from '@/stores/ui-store'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { TwoFactorForm } from './two-factor-form'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/services/auth.service', async (original) => ({
  ...(await original<typeof import('@/services/auth.service')>()),
  verifyTwoFactor: vi.fn(),
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
  useRouter: () => router,
}))
const post = vi.mocked(verifyTwoFactor)

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText('Código de 6 dígitos'), {
    target: { value: code },
  })
}

describe('TwoFactorForm', () => {
  beforeAll(() => {
    // input-otp procura o selo de gerenciadores de senha; o jsdom não tem
    document.elementFromPoint ??= () => null
  })

  beforeEach(() => {
    post.mockReset()
    router.replace.mockReset()
    useUiStore.setState({ twoFactorChallenge: 'ch-1' })
  })

  it('código do app → verifica e vai para o next', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid-1',
      expiresIn: 900,
    })
    renderWithProviders(<TwoFactorForm next="/settings" />)
    expect(
      screen.getByRole('heading', { name: 'Verificação em duas etapas' }),
    ).toBeDefined()

    typeCode('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }))

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/settings'),
    )
    expect(post).toHaveBeenCalledWith({
      challengeToken: 'ch-1',
      code: '123456',
      deviceName: expect.any(String),
    })
  })

  it('código incompleto não chama a API', async () => {
    renderWithProviders(<TwoFactorForm next={null} />)
    typeCode('123')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }))
    expect(await screen.findByText('O código tem 6 dígitos.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('código errado → "Código inválido."', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    renderWithProviders(<TwoFactorForm next={null} />)
    typeCode('000000')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }))
    expect(await screen.findByText('Código inválido.')).toBeDefined()
  })

  it('desafio vencido → "O tempo acabou" com "Entrar de novo"', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_token'))
    renderWithProviders(<TwoFactorForm next="/x" />)
    typeCode('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }))

    expect(
      await screen.findByRole('heading', { name: 'O tempo acabou' }),
    ).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Entrar de novo' }).getAttribute('href'),
    ).toBe('/sign-in?next=%2Fx')
  })

  it('429 → aviso', async () => {
    post.mockRejectedValueOnce(apiError(429, 'rate_limited'))
    renderWithProviders(<TwoFactorForm next={null} />)
    typeCode('123456')
    fireEvent.click(screen.getByRole('button', { name: 'Verificar' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Muitas tentativas',
    )
  })

  it('código de recuperação', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid-1',
      expiresIn: 900,
    })
    renderWithProviders(<TwoFactorForm next={null} />)

    fireEvent.click(
      screen.getByRole('button', { name: 'Usar código de recuperação' }),
    )
    expect(
      screen.getByRole('heading', { name: 'Código de recuperação' }),
    ).toBeDefined()
    fireEvent.change(screen.getByLabelText('Código de recuperação'), {
      target: { value: ' K7QM-2X9D ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
    expect(post).toHaveBeenCalledWith({
      challengeToken: 'ch-1',
      recoveryCode: 'K7QM-2X9D',
      deviceName: expect.any(String),
    })
  })

  it('código de recuperação no formato errado', async () => {
    renderWithProviders(<TwoFactorForm next={null} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Usar código de recuperação' }),
    )
    fireEvent.change(screen.getByLabelText('Código de recuperação'), {
      target: { value: 'abc' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Use o formato xxxx-xxxx.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('volta ao app autenticador', () => {
    renderWithProviders(<TwoFactorForm next={null} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Usar código de recuperação' }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Usar o app autenticador' }),
    )
    expect(
      screen.getByRole('heading', { name: 'Verificação em duas etapas' }),
    ).toBeDefined()
  })
})
