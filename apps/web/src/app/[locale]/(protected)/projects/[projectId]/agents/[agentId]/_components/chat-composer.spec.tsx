import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/testing/providers'

import { ChatComposer } from './chat-composer'

function renderComposer(onSend: (text: string) => Promise<boolean>) {
  renderWithProviders(
    <ChatComposer
      placeholder="Mensagem para Capri"
      disabled={false}
      running={false}
      onSend={onSend}
      onStop={vi.fn()}
    />,
  )
  const field = screen.getByPlaceholderText(
    'Mensagem para Capri',
  ) as HTMLTextAreaElement
  const send = screen.getByRole('button', {
    name: 'Enviar',
  }) as HTMLButtonElement
  return { field, send }
}

describe('ChatComposer', () => {
  it('Enter duas vezes com o envio em andamento manda uma vez só', async () => {
    let finish: (sent: boolean) => void = () => {}
    const onSend = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve
        }),
    )
    const { field, send } = renderComposer(onSend)
    fireEvent.change(field, { target: { value: 'Olá' } })

    fireEvent.keyDown(field, { key: 'Enter' })
    fireEvent.keyDown(field, { key: 'Enter' })
    fireEvent.click(send)

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(send.disabled).toBe(true)

    await act(async () => finish(true))

    expect(field.value).toBe('')
    expect(send.disabled).toBe(false)
  })

  it('envio recusado libera de novo e o texto fica', async () => {
    const onSend = vi.fn().mockResolvedValue(false)
    const { field } = renderComposer(onSend)
    fireEvent.change(field, { target: { value: 'Olá' } })

    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter' })
    })
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter' })
    })

    expect(onSend).toHaveBeenCalledTimes(2)
    expect(field.value).toBe('Olá')
  })
})
