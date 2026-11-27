import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '@/testing/providers'

import { AppShell } from './app-shell'

vi.mock('./app-sidebar', () => ({
  AppSidebar: ({ onOpenFolder }: { onOpenFolder: () => void }) => (
    <button type="button" onClick={onOpenFolder}>
      Abrir pasta
    </button>
  ),
}))
vi.mock('@/components/open-project/open-project-dialog', () => ({
  OpenProjectDialog: ({
    open,
    onOpenChange,
  }: {
    open: boolean
    onOpenChange: (open: boolean) => void
  }) =>
    open ? (
      <div role="dialog" aria-label="Abrir projeto">
        <button type="button" onClick={() => onOpenChange(false)}>
          Fechar
        </button>
      </div>
    ) : null,
}))
vi.mock('@/components/theme-toggle', () => ({ ThemeToggle: () => null }))
vi.mock('@/components/locale-switcher', () => ({ LocaleSwitcher: () => null }))
// jsdom não tem matchMedia; o SidebarProvider pergunta se é celular
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))

describe('AppShell', () => {
  it('"Abrir pasta" no menu abre a janela Abrir projeto; fechar some com ela', () => {
    renderWithProviders(
      <AppShell>
        <p>conteúdo</p>
      </AppShell>,
    )
    expect(screen.getByText('conteúdo')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Abrir pasta' }))
    expect(screen.getByRole('dialog', { name: 'Abrir projeto' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
