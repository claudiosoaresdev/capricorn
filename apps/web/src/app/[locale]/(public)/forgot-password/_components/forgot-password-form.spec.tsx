import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { ForgotPasswordForm } from './forgot-password-form'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}))
const toastSuccess = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { success: toastSuccess } }))
const post = vi.mocked(api.post)

function submitEmail(email: string) {
  fireEvent.change(screen.getByLabelText('E-mail'), {
    target: { value: email },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }))
}

describe('ForgotPasswordForm', () => {
  beforeEach(() => {
    post.mockReset()
    toastSuccess.mockReset()
  })

  it('mostra o título e o link para entrar', () => {
    renderWithProviders(<ForgotPasswordForm />)
    expect(
      screen.getByRole('heading', { name: 'Esqueci a senha' }),
    ).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('valida o e-mail sem chamar a API', async () => {
    renderWithProviders(<ForgotPasswordForm />)
    submitEmail('ana@')
    expect(await screen.findByText('E-mail inválido.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('envia e mostra a mesma resposta para qualquer e-mail', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    renderWithProviders(<ForgotPasswordForm />)
    submitEmail(' ana@capricornlabs.dev ')

    expect(
      await screen.findByRole('heading', { name: 'Confira seu e-mail' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Se existir uma conta para ana@capricornlabs.dev, o link chega em alguns minutos. Ele vale por 1 hora e um uso.',
      ),
    ).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/password/forgot', {
      email: 'ana@capricornlabs.dev',
    })
    expect(
      screen
        .getByRole('link', { name: 'Voltar para entrar' })
        .getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('"Reenviar" pede outro link para o mesmo e-mail', async () => {
    post.mockResolvedValue({ status: 202, data: '' })
    renderWithProviders(<ForgotPasswordForm />)
    submitEmail('ana@capricornlabs.dev')
    fireEvent.click(await screen.findByRole('button', { name: 'Reenviar' }))

    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post).toHaveBeenLastCalledWith('/auth/password/forgot', {
      email: 'ana@capricornlabs.dev',
    })
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Pedimos outro link. Use sempre o mais recente.',
      ),
    )
  })

  it('limite (429) aparece no aviso', async () => {
    post.mockRejectedValueOnce(apiError(429, 'rate_limited'))
    renderWithProviders(<ForgotPasswordForm />)
    submitEmail('ana@capricornlabs.dev')

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Muitas tentativas. Espere um pouco e tente de novo.',
      ),
    )
  })
})
