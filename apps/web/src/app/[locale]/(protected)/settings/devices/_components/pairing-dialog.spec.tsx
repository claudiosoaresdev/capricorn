import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionsQueryKey } from '@/hooks/use-sessions'
import { api } from '@/lib/api/client'
import { renderWithProviders } from '@/testing/providers'

import { PairingDialog } from './pairing-dialog'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value, title }: { value: string; title?: string }) => (
    <div role="img" aria-label={title} data-testid="qr">
      {value}
    </div>
  ),
}))
const toast = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const API = 'https://api.capricorn.app'
const start = new Date('2026-11-25T18:00:00.000Z')

function pairing(id: string, code: string, seconds = 120) {
  return {
    status: 201,
    data: {
      pairingId: id,
      code,
      expiresAt: new Date(Date.now() + seconds * 1000).toISOString(),
    },
  }
}

function renderDialog() {
  const onOpenChange = vi.fn()
  const view = renderWithProviders(
    <PairingDialog open onOpenChange={onOpenChange} apiUrl={API} />,
  )
  return { ...view, onOpenChange }
}

describe('PairingDialog', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    toast.success.mockReset()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(start)
  })
  afterEach(() => vi.useRealTimers())

  it('gera o código, mostra o QR e conta o prazo', async () => {
    post.mockResolvedValueOnce(pairing('p1', 'c0d3'))
    get.mockResolvedValue({ data: { status: 'pending' } })
    renderDialog()

    const qr = await screen.findByTestId('qr')
    expect(qr.textContent).toBe(
      'capricorn://pair?code=c0d3&api=https%3A%2F%2Fapi.capricorn.app',
    )
    expect(post).toHaveBeenCalledWith('/auth/pairing')
    expect(
      screen.getByText('Esperando o celular · vale por 2:00'),
    ).toBeDefined()

    await act(() => vi.advanceTimersByTimeAsync(12_000))
    expect(
      screen.getByText('Esperando o celular · vale por 1:48'),
    ).toBeDefined()
    expect(get).toHaveBeenCalledWith('/auth/pairing/p1')
  })

  it('gerando: o rodapé mostra o indicador junto do aviso', async () => {
    let finish: (value: ReturnType<typeof pairing>) => void = () => {}
    post.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    get.mockResolvedValue({ data: { status: 'pending' } })
    renderDialog()

    const starting = await screen.findByText('Gerando o código…')
    expect(
      starting.parentElement?.querySelector('[data-slot="spinner"]'),
    ).not.toBeNull()

    // termina de gerar: o aviso dá lugar à contagem
    await act(async () => finish(pairing('p1', 'c0d3')))
    expect(await screen.findByTestId('qr')).toBeDefined()
    expect(screen.queryByText('Gerando o código…')).toBeNull()
  })

  it('pareado: mostra o aparelho, avisa e recarrega a lista', async () => {
    post.mockResolvedValueOnce(pairing('p1', 'c0d3'))
    get
      .mockResolvedValueOnce({ data: { status: 'pending' } })
      .mockResolvedValueOnce({
        data: { status: 'paired', deviceName: 'iPhone de Ana' },
      })
    const { queryClient } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    await screen.findByTestId('qr')
    await act(() => vi.advanceTimersByTimeAsync(2000))

    expect(await screen.findByText('Celular conectado')).toBeDefined()
    const status = screen.getByRole('status')
    expect(status.textContent).toContain('Celular conectado')
    expect(status.textContent).toContain(
      'iPhone de Ana entrou na sua conta e já aparece em Aparelhos.',
    )
    expect(screen.queryByTestId('qr')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('iPhone de Ana conectado')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionsQueryKey })
  })

  it('expira pelo relógio, para de consultar e gera outro código', async () => {
    post
      .mockResolvedValueOnce(pairing('p1', 'c0d3', 4))
      .mockResolvedValueOnce(pairing('p2', 'n0v0'))
    get.mockResolvedValue({ data: { status: 'pending' } })
    renderDialog()
    await screen.findByTestId('qr')

    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(await screen.findByText('Código expirou')).toBeDefined()
    const calls = get.mock.calls.length
    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(get.mock.calls.length).toBe(calls)

    fireEvent.click(screen.getByRole('button', { name: 'Gerar outro código' }))
    await waitFor(() =>
      expect(screen.getByTestId('qr').textContent).toContain('code=n0v0'),
    )
    expect(screen.queryByText('Código expirou')).toBeNull()
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('a API dizer expired também encerra', async () => {
    post.mockResolvedValueOnce(pairing('p1', 'c0d3'))
    get.mockResolvedValue({ data: { status: 'expired' } })
    renderDialog()

    expect(await screen.findByText('Código expirou')).toBeDefined()
    expect(screen.getByRole('status').textContent).toContain('Código expirou')
  })

  it('erro ao gerar: aviso e tentar de novo', async () => {
    post.mockRejectedValueOnce(new Error('rede'))
    post.mockResolvedValueOnce(pairing('p1', 'c0d3'))
    renderDialog()

    expect(await screen.findByRole('alert')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Gerar outro código' }))
    expect(await screen.findByTestId('qr')).toBeDefined()
  })
})
