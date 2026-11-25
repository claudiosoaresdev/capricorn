import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { signIn } from '@/services/auth.service'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { LoginForm } from './login-form'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/services/auth.service', async (original) => ({
  ...(await original<typeof import('@/services/auth.service')>()),
  signIn: vi.fn(),
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
  useRouter: () => router,
}))
const post = vi.mocked(signIn)

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('E-mail'), {
    target: { value: email },
  })
  fireEvent.change(screen.getByLabelText('Senha'), {
    target: { value: password },
  })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('LoginForm', () => {
  beforeEach(() => {
    post.mockReset()
    router.push.mockReset()
    router.replace.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('título, links de esqueci a senha, código e criar conta', () => {
    renderWithProviders(<LoginForm next={null} reason={null} />)
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: 'Esqueci a senha' })
        .getAttribute('href'),
    ).toBe('/forgot-password')
    expect(
      screen
        .getByRole('link', { name: 'Entrar com código por e-mail' })
        .getAttribute('href'),
    ).toBe('/sign-in/code')
    expect(
      screen.getByRole('link', { name: 'Criar conta' }).getAttribute('href'),
    ).toBe('/sign-up')
  })

  it('"Esqueci a senha" vem depois do campo de senha, com placeholder', () => {
    renderWithProviders(<LoginForm next={null} reason={null} />)
    const password = screen.getByLabelText('Senha')
    expect(password.getAttribute('placeholder')).toBe('*******')
    expect(screen.getByLabelText('E-mail').getAttribute('placeholder')).toBe(
      'voce@empresa.com',
    )
    const forgot = screen.getByRole('link', { name: 'Esqueci a senha' })
    expect(
      password.compareDocumentPosition(forgot) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('o link de entrar com código leva o next', () => {
    renderWithProviders(<LoginForm next="/invites" reason={null} />)
    expect(
      screen
        .getByRole('link', { name: 'Entrar com código por e-mail' })
        .getAttribute('href'),
    ).toBe('/sign-in/code?next=%2Finvites')
  })

  it('valida sem chamar a API', async () => {
    renderWithProviders(<LoginForm next={null} reason={null} />)
    submit()
    expect(await screen.findByText('Informe o e-mail.')).toBeDefined()
    expect(screen.getByText('Informe a senha.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('sucesso → vai para o next', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid-1',
      expiresIn: 900,
    })
    renderWithProviders(<LoginForm next="/settings" reason={null} />)
    fill(' ana@capricornlabs.dev ', 'senha-forte-12')
    submit()

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/settings'),
    )
    expect(post).toHaveBeenCalledWith({
      email: 'ana@capricornlabs.dev',
      password: 'senha-forte-12',
      deviceName: expect.any(String),
    })
  })

  it('sucesso sem next → início', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid-1',
      expiresIn: 900,
    })
    renderWithProviders(<LoginForm next={null} reason={null} />)
    fill('ana@capricornlabs.dev', 'x')
    submit()
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
  })

  it('duas etapas → /sign-in/two-factor levando o next', async () => {
    post.mockResolvedValueOnce({
      mfaRequired: true,
      challengeToken: 'ch-1',
      expiresIn: 300,
    })
    renderWithProviders(<LoginForm next="/x?y=1" reason={null} />)
    fill('ana@capricornlabs.dev', 'x')
    submit()
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        '/sign-in/two-factor?next=%2Fx%3Fy%3D1',
      ),
    )
  })

  it('credenciais erradas → aviso genérico e senha marcada', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_credentials'))
    renderWithProviders(<LoginForm next={null} reason={null} />)
    fill('ana@capricornlabs.dev', 'errada')
    submit()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'E-mail ou senha incorretos.',
    )
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBe(
      'true',
    )
  })

  it('429 → "Muitas tentativas" com os minutos e botão travado até liberar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    post.mockRejectedValueOnce(
      apiError(429, 'rate_limited', { 'retry-after': '690' }),
    )
    renderWithProviders(<LoginForm next={null} reason={null} />)
    fill('ana@capricornlabs.dev', 'x')
    submit()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Muitas tentativas')
    expect(alert.textContent).toContain(
      'Tente de novo em 12 min ou redefina a senha.',
    )
    const button = screen.getByRole('button', { name: 'Entrar' })
    expect(button.hasAttribute('disabled')).toBe(true)

    await act(() => vi.advanceTimersByTimeAsync(690_000))
    expect(button.hasAttribute('disabled')).toBe(false)
  })

  it('motivo session_expired → aviso de sessão expirada', () => {
    renderWithProviders(<LoginForm next={null} reason="session_expired" />)
    expect(screen.getByRole('alert').textContent).toContain(
      'Sua sessão expirou',
    )
  })

  it('motivo refresh_reuse → aviso de sessão encerrada', () => {
    renderWithProviders(<LoginForm next={null} reason="refresh_reuse" />)
    expect(screen.getByRole('alert').textContent).toContain(
      'Sua sessão foi encerrada',
    )
  })

  it('motivo desconhecido não mostra aviso', () => {
    renderWithProviders(<LoginForm next={null} reason="qualquer" />)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
