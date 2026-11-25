import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { ChangePasswordForm } from './change-password-form'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }))
const toast = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const session = (id: string, current = false) => ({
  id,
  deviceName: id,
  deviceKind: 'desktop',
  lastUsedAt: '2026-11-25T18:00:00.000Z',
  current,
})

function fill(current: string, next: string) {
  fireEvent.change(screen.getByLabelText('Senha atual'), {
    target: { value: current },
  })
  fireEvent.change(screen.getByLabelText('Nova senha'), {
    target: { value: next },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Trocar senha' }))
}

describe('ChangePasswordForm', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    toast.success.mockReset()
    router.push.mockReset()
    get.mockResolvedValue({
      data: { sessions: [session('a', true), session('b'), session('c')] },
    })
  })

  it('avisa quantos outros aparelhos vão sair', async () => {
    renderWithProviders(<ChangePasswordForm />)
    expect(
      await screen.findByText('2 outros aparelhos vão sair.'),
    ).toBeDefined()
  })

  it('valida antes de enviar', async () => {
    renderWithProviders(<ChangePasswordForm />)
    fill('', 'curta')
    expect(await screen.findByText('Informe a senha atual.')).toBeDefined()
    expect(screen.getByText('Use pelo menos 12 caracteres.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('sucesso: toast com a contagem (plural) e limpa o formulário', async () => {
    post.mockResolvedValueOnce({ data: { revoked: 2 } })
    renderWithProviders(<ChangePasswordForm />)
    fill('senha antiga', 'nova senha bem longa')

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/auth/password/change', {
        currentPassword: 'senha antiga',
        newPassword: 'nova senha bem longa',
      }),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Senha trocada. 2 aparelhos saíram.',
        expect.objectContaining({
          action: expect.objectContaining({ label: 'Ver aparelhos' }),
        }),
      ),
    )
    const action = toast.success.mock.calls[0]![1].action as {
      onClick: () => void
    }
    action.onClick()
    expect(router.push).toHaveBeenCalledWith('/settings/devices')
    expect(
      (screen.getByLabelText('Senha atual') as HTMLInputElement).value,
    ).toBe('')
  })

  it('as senhas não ficam no cache de mutações depois do sucesso', async () => {
    post.mockResolvedValueOnce({ data: { revoked: 0 } })
    const { queryClient } = renderWithProviders(<ChangePasswordForm />)
    fill('senha antiga', 'nova senha bem longa')
    await waitFor(() => expect(toast.success).toHaveBeenCalled())

    await waitFor(() =>
      expect(
        JSON.stringify(
          queryClient
            .getMutationCache()
            .getAll()
            .map((mutation) => mutation.state.variables),
        ),
      ).not.toContain('nova senha bem longa'),
    )
  })

  it('singular: "1 aparelho saiu."', async () => {
    post.mockResolvedValueOnce({ data: { revoked: 1 } })
    renderWithProviders(<ChangePasswordForm />)
    fill('senha antiga', 'nova senha bem longa')
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Senha trocada. 1 aparelho saiu.',
        expect.anything(),
      ),
    )
  })

  it('senha atual errada: erro no campo', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_credentials'))
    renderWithProviders(<ChangePasswordForm />)
    fill('errada', 'nova senha bem longa')
    expect(await screen.findByText('Senha atual incorreta.')).toBeDefined()
    // só o erro do campo (FieldError), sem aviso geral (Alert)
    expect(
      screen
        .queryAllByRole('alert')
        .map((alert) => alert.getAttribute('data-slot')),
    ).toEqual(['field-error'])
  })

  it('429: "Muitas tentativas" com os minutos', async () => {
    post.mockRejectedValueOnce(
      apiError(429, 'rate_limited', { 'retry-after': '600' }),
    )
    renderWithProviders(<ChangePasswordForm />)
    fill('senha antiga', 'nova senha bem longa')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Muitas tentativas')
    expect(alert.textContent).toContain('Tente de novo em 10 min.')
  })
})
