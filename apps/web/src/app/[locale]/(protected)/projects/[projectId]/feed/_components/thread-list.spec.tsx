import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { generalThread, taskThread } from '@/testing/feed-fixtures'
import { at } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { ThreadList } from './thread-list'

const threads = [
  generalThread({
    postCount: 3,
    lastPost: { by: 'Capri', text: 'resumo do dia no ar', at: at(17, 50) },
  }),
  taskThread(),
  taskThread({
    id: 'th-3',
    task: {
      n: 3,
      title: 'Visual das páginas',
      status: 'pending',
      planTitle: 'Central de ajuda',
    },
    postCount: 0,
    lastPost: null,
  }),
]

describe('ThreadList', () => {
  it('"THREADS · {n}", a Geral primeiro e "{n} {título}" por tarefa com o status', () => {
    const onSelect = vi.fn()
    renderWithProviders(
      <ThreadList threads={threads} selectedId="th-2" onSelect={onSelect} />,
    )
    expect(screen.getByText('THREADS · 3')).toBeDefined()
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(3)
    const items = buttons as [HTMLElement, HTMLElement, HTMLElement]
    expect(within(items[0]).getByText('#')).toBeDefined()
    expect(within(items[0]).getByText('Geral do projeto')).toBeDefined()
    expect(
      within(items[0]).getByText('Capri: resumo do dia no ar'),
    ).toBeDefined()
    expect(within(items[0]).getByText('17h50')).toBeDefined()
    expect(within(items[1]).getByText('2')).toBeDefined()
    expect(within(items[1]).getByText('Busca em português')).toBeDefined()
    expect(within(items[1]).getByText('Trabalhando')).toBeDefined()
    expect(
      within(items[1]).getByText('Nyx: Juno ajuda por 30 min'),
    ).toBeDefined()
    expect(items[1].getAttribute('aria-current')).toBe('true')
    expect(items[0].getAttribute('aria-current')).toBeNull()
    expect(within(items[2]).getByText('Esperando')).toBeDefined()
    expect(within(items[2]).queryByText(/:/)).toBeNull()
    expect(
      screen.getByText(
        'Toda conversa entre agentes passa por aqui. Não existe canal escondido: se não está no feed, não aconteceu.',
      ),
    ).toBeDefined()
    fireEvent.click(items[2])
    expect(onSelect).toHaveBeenCalledWith('th-3')
  })

  it('Geral sem posts: "Nenhum post ainda"; tarefa sumida: só o título que houver', () => {
    renderWithProviders(
      <ThreadList
        threads={[
          generalThread(),
          taskThread({ id: 'gone', task: null, lastPost: null }),
        ]}
        selectedId="th-geral"
        onSelect={vi.fn()}
      />,
    )
    expect(screen.getByText('Nenhum post ainda')).toBeDefined()
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })
})
