import { render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import {
  Command,
  CommandDialog,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from './command'

describe('Command', () => {
  beforeAll(() => {
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('busca padrão: caixa com borda; "line": só o divisor embaixo', () => {
    render(
      <>
        <Command>
          <CommandInput placeholder="padrão" />
        </Command>
        <Command>
          <CommandInput variant="line" placeholder="linha" />
        </Command>
      </>,
    )
    const wrapper = (placeholder: string) =>
      screen
        .getByPlaceholderText(placeholder)
        .closest('[data-slot="command-input-wrapper"]')
    expect(wrapper('padrão')?.className).toBe('p-1 pb-0')
    expect(wrapper('linha')?.className).toContain('border-b border-divider')
  })

  it('CommandDialog abre a paleta com atalhos nos itens', () => {
    render(
      <CommandDialog open title="Paleta" description="Procure um comando">
        <Command>
          <CommandList>
            <CommandItem>
              Abrir
              <CommandShortcut>⌘O</CommandShortcut>
            </CommandItem>
          </CommandList>
        </Command>
      </CommandDialog>,
    )
    expect(screen.getByRole('dialog', { name: 'Paleta' })).toBeDefined()
    expect(screen.getByText('⌘O').getAttribute('data-slot')).toBe(
      'command-shortcut',
    )
  })

  it('CommandDialog sem título usa os textos padrão do shadcn', () => {
    render(
      <CommandDialog open showCloseButton>
        <Command />
      </CommandDialog>,
    )
    expect(
      screen.getByRole('dialog', { name: 'Command Palette' }),
    ).toBeDefined()
  })
})
