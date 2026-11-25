import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { ResetPasswordForm } from './reset-password-form'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}))
const post = vi.mocked(api.post)

function submitPassword(password: string) {
  fireEvent.change(screen.getByLabelText('Nova senha'), {
    target: { value: password },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
}

describe('ResetPasswordForm', () => {
  beforeEach(() => post.mockReset())

  it('mostra o formulário quando há token, sem chamar a API', () => {
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=t1' })
    expect(screen.getByRole('heading', { name: 'Nova senha' })).toBeDefined()
    expect(screen.getByText('Link válido por 1 h')).toBeDefined()
    expect(screen.getByText('0 de 12 caracteres no mínimo')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('valida a senha antes de enviar', async () => {
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=t1' })
    submitPassword('a'.repeat(73))
    expect(
      await screen.findByText('Senha longa demais. Use até 72 bytes.'),
    ).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('salva com o token no corpo e mostra "Senha alterada"', async () => {
    post.mockResolvedValueOnce({ status: 204, data: '' })
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=t1' })
    submitPassword('senha-bem-longa')

    expect(
      await screen.findByRole('heading', { name: 'Senha alterada' }),
    ).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/password/reset', {
      token: 't1',
      newPassword: 'senha-bem-longa',
    })
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('token vencido: "Link expirado" com "Pedir outro link"', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_token'))
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=velho' })
    submitPassword('senha-bem-longa')

    expect(
      await screen.findByRole('heading', { name: 'Link expirado' }),
    ).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: 'Pedir outro link' })
        .getAttribute('href'),
    ).toBe('/forgot-password')
  })

  it('token malformado (422 invalid_request): também "Link expirado"', async () => {
    post.mockRejectedValueOnce(apiError(422, 'invalid_request'))
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=%20' })
    submitPassword('senha-bem-longa')

    expect(
      await screen.findByRole('heading', { name: 'Link expirado' }),
    ).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sem token: "Link expirado" direto', () => {
    renderWithProviders(<ResetPasswordForm />)
    expect(screen.getByRole('heading', { name: 'Link expirado' })).toBeDefined()
  })

  it('regra de senha da API vira erro no campo', async () => {
    post.mockRejectedValueOnce(apiError(422, 'weak_password'))
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=t1' })
    submitPassword('senha-bem-longa')

    expect(
      await screen.findByText('Use pelo menos 12 caracteres.'),
    ).toBeDefined()
  })

  it('outros erros no aviso', async () => {
    post.mockRejectedValueOnce(apiError(500, 'x'))
    renderWithProviders(<ResetPasswordForm />, { searchParams: '?token=t1' })
    submitPassword('senha-bem-longa')

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Algo deu errado. Tente de novo.',
      ),
    )
  })
})
