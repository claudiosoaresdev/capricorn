import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { api } from '@/lib/api/client'
import { verifyLoginCode } from '@/services/auth.service'
import { useUiStore } from '@/stores/ui-store'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { VerifyCodeForm } from './verify-code-form'

vi.mock('@/services/auth.service', async (original) => ({
  ...(await original<typeof import('@/services/auth.service')>()),
  verifyLoginCode: vi.fn(),
}))
vi.mock('@/lib/api/client', () => ({
  api: { post: vi.fn() },
}))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
  useRouter: () => router,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))
const verifyPost = vi.mocked(verifyLoginCode)
const requestPost = vi.mocked(api.post)

const email = 'ana@capricornlabs.dev'

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText('Código de 6 dígitos'), {
    target: { value: code },
  })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('VerifyCodeForm', () => {
  beforeAll(() => {
    // input-otp procura o selo de gerenciadores de senha; o jsdom não tem
    document.elementFromPoint ??= () => null
  })

  beforeEach(() => {
    verifyPost.mockReset()
    requestPost.mockReset()
    router.push.mockReset()
    router.replace.mockReset()
    useUiStore.setState({ pendingEmail: email })
  })
  afterEach(() => vi.useRealTimers())

  it('sem e-mail pendente (página aberta direto) → volta para pedir o código', async () => {
    useUiStore.setState({ pendingEmail: null })
    renderWithProviders(<VerifyCodeForm next="/settings" />)
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        '/sign-in/code?next=%2Fsettings',
      ),
    )
  })

  it('título e texto com o e-mail', () => {
    renderWithProviders(<VerifyCodeForm next={null} />)
    expect(
      screen.getByRole('heading', { name: 'Digite o código' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        `Se existir uma conta para ${email}, o código chega em instantes. Vale por 10 minutos.`,
      ),
    ).toBeDefined()
  })

  it('código certo → entra, esquece o e-mail e vai para o next', async () => {
    verifyPost.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid-1',
      expiresIn: 900,
    })
    renderWithProviders(<VerifyCodeForm next="/settings" />)
    typeCode('482913')
    submit()

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/settings'),
    )
    expect(verifyPost).toHaveBeenCalledWith({
      email,
      code: '482913',
      deviceName: expect.any(String),
    })
    expect(useUiStore.getState().pendingEmail).toBeNull()
    // esquecer o e-mail não pode mandar de volta para o pedido do código
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(router.replace).toHaveBeenCalledTimes(1)
  })

  it('duas etapas → /sign-in/two-factor com o next', async () => {
    verifyPost.mockResolvedValueOnce({
      mfaRequired: true,
      challengeToken: 'ch-1',
      expiresIn: 300,
    })
    renderWithProviders(<VerifyCodeForm next="/settings" />)
    typeCode('482913')
    submit()
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        '/sign-in/two-factor?next=%2Fsettings',
      ),
    )
  })

  it('código incompleto não chama a API', async () => {
    renderWithProviders(<VerifyCodeForm next={null} />)
    typeCode('482')
    submit()
    expect(await screen.findByText('O código tem 6 dígitos.')).toBeDefined()
    expect(verifyPost).not.toHaveBeenCalled()
  })

  it('invalid_code → mensagem no campo', async () => {
    verifyPost.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    renderWithProviders(<VerifyCodeForm next={null} />)
    typeCode('000000')
    submit()
    expect(
      await screen.findByText('Código inválido ou expirado.'),
    ).toBeDefined()
    expect(
      screen.getByLabelText('Código de 6 dígitos').getAttribute('aria-invalid'),
    ).toBe('true')
  })

  it('429 → "Muitas tentativas" com os minutos', async () => {
    verifyPost.mockRejectedValueOnce(
      apiError(429, 'rate_limited', { 'retry-after': '120' }),
    )
    renderWithProviders(<VerifyCodeForm next={null} />)
    typeCode('482913')
    submit()
    expect(await screen.findByText('Muitas tentativas')).toBeDefined()
    expect(screen.getByText('Tente de novo em 2 min.')).toBeDefined()
  })

  it('reenviar só depois de 60 s; reenviar pede outro código e reinicia a contagem', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    requestPost.mockResolvedValue({ status: 202, data: '' })
    renderWithProviders(<VerifyCodeForm next={null} />)

    expect(screen.getByText('Reenviar em 1:00')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Reenviar' })).toBeNull()

    act(() => vi.advanceTimersByTime(18_000))
    expect(screen.getByText('Reenviar em 0:42')).toBeDefined()

    act(() => vi.advanceTimersByTime(42_000))
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar' }))

    await waitFor(() =>
      expect(requestPost).toHaveBeenCalledWith('/auth/login/code/request', {
        email,
        deviceName: expect.any(String),
      }),
    )
    expect(await screen.findByText('Reenviar em 1:00')).toBeDefined()
  })
})
