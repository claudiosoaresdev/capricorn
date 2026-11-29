import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AgentActivity, TypingDots } from './agent-activity'

const text = (element: Element) => element.textContent?.replace(/\s+/g, ' ')

describe('AgentActivity', () => {
  it('trabalhando: ponto vivo, nome e a ferramenta (o alvo em mono)', () => {
    const { container } = render(
      <AgentActivity
        name="Juno"
        state="working"
        summary="Rodando npm run build"
        fallback="trabalhando"
      />,
    )
    expect(text(container.firstElementChild!)).toBe(
      'Juno · Rodando npm run build',
    )
    expect(screen.getByText('npm run build').className).toContain('font-mono')
    expect(container.querySelector('[data-state="working"]')).not.toBeNull()
  })

  it('trabalhando sem ferramenta e sem nome: o texto de reserva', () => {
    const { container } = render(
      <AgentActivity state="working" summary={null} fallback="trabalhando" />,
    )
    expect(text(container.firstElementChild!)).toBe('trabalhando')
  })

  it('ferramenta de uma palavra: sem o alvo em mono', () => {
    render(
      <AgentActivity
        state="working"
        summary="Pensando"
        fallback="trabalhando"
      />,
    )
    expect(screen.getByText('Pensando').className).not.toContain('font-mono')
  })

  it('na fila: o anel e o texto da fila, mesmo com resumo', () => {
    const { container } = render(
      <AgentActivity
        name="Juno"
        state="queued"
        summary="ignorado"
        fallback="na fila"
      />,
    )
    expect(text(container.firstElementChild!)).toBe('Juno · na fila')
    expect(container.querySelector('[data-state="queued"]')).not.toBeNull()
  })

  it('os três pontos de digitação ficam fora da leitura', () => {
    const { container } = render(<TypingDots />)
    expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe(
      'true',
    )
    expect(container.querySelectorAll('span span')).toHaveLength(3)
  })
})
