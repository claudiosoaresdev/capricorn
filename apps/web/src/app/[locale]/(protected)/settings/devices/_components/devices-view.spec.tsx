import { signOut } from 'next-auth/react'

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { DevicesView } from './devices-view'

vi.mock('next-auth/react', () => ({ signOut: vi.fn() }))
vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({ useRouter: () => router }))
const toast = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <div data-testid="qr" /> }))

const get = vi.mocked(api.get)
const patch = vi.mocked(api.patch)
const del = vi.mocked(api.delete)
const post = vi.mocked(api.post)

const sessions = [
  {
    id: 'me',
    deviceName: 'MacBook do Claudio',
    deviceKind: 'desktop',
    lastUsedAt: new Date().toISOString(),
    current: true,
  },
  {
    id: 'phone',
    deviceName: 'iPhone de Claudio',
    deviceKind: 'mobile',
    lastUsedAt: '2026-11-25T16:00:00.000Z',
    current: false,
  },
]

function renderView(searchParams = '') {
  get.mockResolvedValue({ data: { sessions } })
  const onUrlUpdate = vi.fn()
  renderWithProviders(<DevicesView pairingApiUrl="https://api.test" />, {
    searchParams,
    onUrlUpdate,
  })
  return { onUrlUpdate }
}

describe('DevicesView', () => {
  beforeEach(() => {
    for (const fn of [get, patch, del, post]) fn.mockReset()
    router.replace.mockReset()
    toast.success.mockReset()
  })

  it('carrega e mostra os aparelhos', async () => {
    renderView()
    expect(await screen.findByText('MacBook do Claudio')).toBeDefined()
    expect(get).toHaveBeenCalledWith('/auth/sessions')
  })

  it('renomear: valida, manda o nome aparado e fecha', async () => {
    patch.mockResolvedValueOnce({ status: 204 })
    renderView()
    // espera a lista pelo texto e acha o botão pelo aria-label: *ByRole na
    // página inteira é lento demais sob carga (cobertura + turbo em paralelo)
    await screen.findByText('iPhone de Claudio')
    fireEvent.click(screen.getByLabelText('Renomear iPhone de Claudio'))
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByLabelText('Nome do aparelho')
    expect((input as HTMLInputElement).value).toBe('iPhone de Claudio')

    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(
      await within(dialog).findByText('Dê um nome ao aparelho.'),
    ).toBeDefined()
    expect(patch).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '  iPhone da Ana ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/auth/sessions/phone', {
        deviceName: 'iPhone da Ana',
      }),
    )
    // o toast sai antes de fechar (onSuccess): espera um, depois o outro
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Aparelho renomeado.'),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('renomear: 422 da API vira erro no campo', async () => {
    patch.mockRejectedValueOnce(apiError(422, 'invalid_request'))
    renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Renomear iPhone de Claudio' }),
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    expect(await within(dialog).findByRole('alert')).toBeDefined()
    expect(screen.getByRole('dialog')).toBeDefined()
  })

  it('desconectar outro: confirma e chama DELETE', async () => {
    del.mockResolvedValueOnce({ status: 204 })
    renderView()
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Desconectar iPhone de Claudio',
      }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Desconectar iPhone de Claudio?'),
    ).toBeDefined()
    expect(within(dialog).getByText(/pareie de novo pelo QR/)).toBeDefined()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Desconectar' }))

    await waitFor(() =>
      expect(del).toHaveBeenCalledWith('/auth/sessions/phone'),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'iPhone de Claudio foi desconectado.',
      ),
    )
  })

  it('"Sair" no aparelho atual encerra a sessão e vai ao login', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }))

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'))
    expect(post).toHaveBeenCalledWith('/auth/logout')
    expect(signOut).toHaveBeenCalledWith({ redirect: false })
    expect(del).not.toHaveBeenCalled()
  })

  it('desconectar os outros: confirma e avisa quantos saíram', async () => {
    del.mockResolvedValueOnce({ data: { revoked: 2 } })
    renderView()
    await screen.findByText('iPhone de Claudio')
    fireEvent.click(
      await screen.findByRole('button', { name: 'Desconectar os outros' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Desconectar os outros' }),
    )

    await waitFor(() =>
      expect(del).toHaveBeenCalledWith('/auth/sessions', {
        params: { scope: 'others' },
      }),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('2 aparelhos saíram.'),
    )
  })

  it('"Parear celular" abre a janela (?parear=true na URL)', async () => {
    post.mockResolvedValueOnce({
      data: {
        pairingId: 'p1',
        code: 'c',
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
    })
    get.mockResolvedValue({ data: { status: 'pending' } })
    const { onUrlUpdate } = renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Parear celular' }),
    )

    expect(await screen.findByRole('dialog')).toBeDefined()
    await waitFor(() =>
      expect(onUrlUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ queryString: '?parear=true' }),
      ),
    )
  })

  it('a ordem vem da URL', async () => {
    renderView('?ordem=antigos')
    await screen.findByText('MacBook do Claudio')
    expect(
      screen
        .getByRole('columnheader', { name: /Último uso/ })
        .getAttribute('aria-sort'),
    ).toBe('ascending')
  })
})
