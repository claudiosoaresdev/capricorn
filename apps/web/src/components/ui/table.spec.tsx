import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table'

function renderTable(variant?: 'default' | 'outline') {
  return render(
    <Table variant={variant}>
      <TableHeader>
        <TableRow>
          <TableHead className="px-2">Nome</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>Ana</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  )
}

const slot = (container: HTMLElement, name: string) =>
  container.querySelector(`[data-slot="${name}"]`)?.className ?? ''

describe('Table variant="outline"', () => {
  it('põe a moldura no contêiner (sem outro div em volta)', () => {
    const { container } = renderTable('outline')
    const frame = container.firstElementChild
    expect(frame?.getAttribute('data-slot')).toBe('table-container')
    expect(frame?.className).toContain('rounded-md')
    expect(frame?.className).toContain('border-border')
    expect(frame?.className).toContain('overflow-x-auto')
  })

  it('estiliza cabeçalho, títulos, linhas e células; o className ainda ajusta', () => {
    const { container } = renderTable('outline')
    expect(slot(container, 'table-header')).toContain('bg-fill-1')
    const head = slot(container, 'table-head')
    expect(head).toContain('text-text-muted')
    expect(head).toContain('font-semibold')
    // o px-2 de quem usa vence o px-4 da variante
    expect(head).toContain('px-2')
    expect(head).not.toContain('px-4')
    expect(slot(container, 'table-row')).toContain('hover:bg-transparent')
    expect(slot(container, 'table-cell')).toContain('px-4 py-3')
  })

  it('padrão: sem moldura nem os ajustes da variante', () => {
    const { container } = renderTable()
    expect(slot(container, 'table-container')).not.toContain('border')
    expect(slot(container, 'table-header')).not.toContain('bg-fill-1')
    expect(slot(container, 'table-cell')).not.toContain('px-4')
  })
})
