import { NextIntlClientProvider } from 'next-intl'

import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_PROJECT_PERMISSIONS } from '@capricorn/agents'

import messages from '../../../messages/pt-BR.json'
import { PermissionsStep } from './permissions-step'

function renderStep(onChange = vi.fn()) {
  render(
    <NextIntlClientProvider locale="pt-BR" messages={messages} timeZone="UTC">
      <PermissionsStep
        permissions={DEFAULT_PROJECT_PERMISSIONS}
        onChange={onChange}
      />
    </NextIntlClientProvider>,
  )
  return onChange
}

describe('PermissionsStep', () => {
  it('tabela rank × Ler/Editar/Rodar/Push com o padrão', () => {
    renderStep()
    const table = screen.getByRole('table', {
      name: 'O que cada rank pode fazer neste projeto',
    })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Rank', 'Ler', 'Editar', 'Rodar', 'Push'])
    const marks = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => `${row.textContent}`)
    expect(marks).toEqual([
      '▮ Recruta✓———',
      '▮▮ Operador✓✓!—',
      '▮▮▮ Especialista✓✓✓!',
      '▮▮▮▮ Elite✓✓✓✓',
      '▮▮▮▮▮ Lenda✓✓✓✓',
    ])
    expect(
      screen.getByRole('rowheader', { name: 'Operador' }).className,
    ).toContain('text-rank-operador')
  })

  it('clique alterna com nextPermissionLevel e muda só a célula', () => {
    const onChange = renderStep()
    fireEvent.click(
      screen.getByRole('button', { name: 'Recruta · Editar: não pode' }),
    )
    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_PROJECT_PERMISSIONS,
      RECRUIT: { ...DEFAULT_PROJECT_PERMISSIONS.RECRUIT, EDIT: 'allow' },
    })
  })

  it('legenda ✓ pode · ! pede sua vez · — não pode', () => {
    renderStep()
    expect(screen.getByText('pode').parentElement?.textContent).toBe(
      '✓ pode! pede sua vez— não pode',
    )
  })
})
