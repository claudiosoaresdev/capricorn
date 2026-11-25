import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { useUiStore } from '@/stores/ui-store'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { RequestCodeForm } from './request-code-form'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
  useRouter: () => router,
}))
const post = vi.mocked(api.post)

function submit(email: string) {
  fireEvent.change(screen.getByLabelText('E-mail'), {
    target: { value: email },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }))
}

describe('RequestCodeForm', () => {
  beforeEach(() => {
    post.mockReset()
    router.push.mockReset()
    useUiStore.setState({ pendingEmail: null })
  })

  it('título, texto do Paper e link para entrar com senha (com o next)', () => {
    renderWithProviders(<RequestCodeForm next="/configuracoes" />)
    expect(
      screen.getByRole('heading', { name: 'Entrar com código' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Mandamos um código de 6 dígitos para o seu e-mail. Ele vale por 10 minutos.',
      ),
    ).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: 'Entrar com senha' })
        .getAttribute('href'),
    ).toBe('/login?next=%2Fconfiguracoes')
  })

  it('valida o e-mail sem chamar a API', async () => {
    renderWithProviders(<RequestCodeForm next={null} />)
    submit('ana')
    expect(await screen.findByText('E-mail inválido.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('envia, guarda o e-mail no store (não na URL) e vai digitar o código', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    renderWithProviders(<RequestCodeForm next="/configuracoes" />)
    submit(' ana@capricornlabs.dev ')

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        '/login/codigo/verificar?next=%2Fconfiguracoes',
      ),
    )
    expect(post).toHaveBeenCalledWith('/auth/login/code/request', {
      email: 'ana@capricornlabs.dev',
      deviceName: expect.any(String),
    })
    expect(useUiStore.getState().pendingEmail).toBe('ana@capricornlabs.dev')
  })

  it('volta com o e-mail já preenchido', () => {
    useUiStore.setState({ pendingEmail: 'ana@capricornlabs.dev' })
    renderWithProviders(<RequestCodeForm next={null} />)
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe(
      'ana@capricornlabs.dev',
    )
  })

  it('429 → "Muitas tentativas" com os minutos do Retry-After', async () => {
    post.mockRejectedValueOnce(
      apiError(429, 'rate_limited', { 'retry-after': '600' }),
    )
    renderWithProviders(<RequestCodeForm next={null} />)
    submit('ana@capricornlabs.dev')

    expect(await screen.findByText('Muitas tentativas')).toBeDefined()
    expect(screen.getByText('Tente de novo em 10 min.')).toBeDefined()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('falha de rede → aviso geral', async () => {
    post.mockRejectedValueOnce(new Error('rede'))
    renderWithProviders(<RequestCodeForm next={null} />)
    submit('ana@capricornlabs.dev')
    expect(
      await screen.findByText('Algo deu errado. Tente de novo.'),
    ).toBeDefined()
  })
})
