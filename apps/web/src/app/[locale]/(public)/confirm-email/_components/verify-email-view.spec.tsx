import { StrictMode } from 'react'

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { AxiosError } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { VerifyEmailView } from './verify-email-view'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}))
const post = vi.mocked(api.post)

describe('VerifyEmailView', () => {
  beforeEach(() => post.mockReset())

  it('confirma com o token do link (uma vez, mesmo em StrictMode)', async () => {
    post.mockResolvedValue({ status: 204, data: '' })
    renderWithProviders(
      <StrictMode>
        <VerifyEmailView />
      </StrictMode>,
      { searchParams: '?token=tok-123' },
    )

    expect(
      screen.getByRole('heading', { name: 'Confirmando seu e-mail…' }),
    ).toBeDefined()
    expect(
      await screen.findByRole('heading', { name: 'E-mail confirmado' }),
    ).toBeDefined()
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/auth/verify-email', {
      token: 'tok-123',
    })
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('token inválido, usado ou vencido: texto neutro e saída para entrar', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_token'))
    renderWithProviders(<VerifyEmailView />, { searchParams: '?token=velho' })

    expect(
      await screen.findByRole('heading', { name: 'Link já usado ou expirado' }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Links de confirmação valem 24 horas e um uso. Se você já confirmou, é só entrar; se não, entre e peça outro.',
      ),
    ).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('sem token (ex.: recarregou depois de usar): link já usado ou expirado, sem chamar a API', () => {
    renderWithProviders(<VerifyEmailView />)
    expect(
      screen.getByRole('heading', { name: 'Link já usado ou expirado' }),
    ).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('falha de rede: mostra o erro e tenta de novo com o mesmo token', async () => {
    post
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
      .mockResolvedValueOnce({ status: 204, data: '' })
    renderWithProviders(<VerifyEmailView />, { searchParams: '?token=tok-9' })

    expect(
      await screen.findByRole('heading', { name: 'Não deu para confirmar' }),
    ).toBeDefined()
    expect(
      screen.getByText('Sem conexão com o servidor. Tente de novo.'),
    ).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', { name: 'E-mail confirmado' }),
    ).toBeDefined()
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post).toHaveBeenLastCalledWith('/auth/verify-email', {
      token: 'tok-9',
    })
  })
})
