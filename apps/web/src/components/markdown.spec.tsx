import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { isCitation, Markdown, safeUrl } from './markdown'

// sem shiki no teste: as linhas saem como texto puro
vi.mock('@/lib/highlighter', () => ({
  loadHighlighter: vi.fn(() => new Promise(() => {})),
}))

function renderMd(text: string) {
  return render(<Markdown>{text}</Markdown>)
}

describe('Markdown', () => {
  it('títulos, listas, negrito e código em linha', () => {
    const { container } = renderMd(
      [
        '## Estrutura',
        '',
        '- **apps/web** em Next',
        '- `packages/` compartilhados',
        '',
        '1. primeiro',
        '2. segundo',
        '',
        '#### Detalhe',
        '',
        '> nota',
        '',
        '---',
      ].join('\n'),
    )

    expect(
      screen.getByRole('heading', { level: 2, name: 'Estrutura' }),
    ).toBeDefined()
    expect(
      screen.getByRole('heading', { level: 4, name: 'Detalhe' }),
    ).toBeDefined()
    expect(screen.getByText('apps/web').tagName).toBe('STRONG')
    expect(screen.getByText('packages/').tagName).toBe('CODE')
    expect(container.querySelectorAll('ul > li')).toHaveLength(2)
    expect(container.querySelectorAll('ol > li')).toHaveLength(2)
    expect(container.querySelector('blockquote')?.textContent).toContain('nota')
    expect(container.querySelector('[data-slot=separator]')).not.toBeNull()
    expect(container.textContent).not.toContain('##')
    expect(container.textContent).not.toContain('**')
  })

  it('todos os níveis de título', () => {
    renderMd('# a\n\n### c\n\n##### e\n\n###### f')
    for (const level of [1, 3, 5, 6]) {
      expect(screen.getByRole('heading', { level })).toBeDefined()
    }
  })

  it('cerca de código vira o bloco de código, com a linguagem', () => {
    const { container } = renderMd('```sh\nnpm i\n\nnpm test\n```')
    const block = container.querySelector('[data-slot=code-block]')
    expect(block?.getAttribute('data-language')).toBe('sh')
    const lines = container.querySelectorAll('[data-slot=code-block-line]')
    expect(Array.from(lines, (l) => l.textContent)).toEqual([
      'npm i',
      '\n',
      'npm test',
    ])
  })

  it('cerca sem linguagem', () => {
    const { container } = renderMd('```\nx\n```')
    const block = container.querySelector('[data-slot=code-block]')
    expect(block?.hasAttribute('data-language')).toBe(false)
    expect(block?.textContent).toBe('x')
  })

  it('cerca vazia', () => {
    const { container } = renderMd('```\n```')
    expect(container.querySelector('[data-slot=code-block]')).not.toBeNull()
  })

  it('cerca pela metade (stream) não quebra', () => {
    const { container, rerender } = renderMd('Veja:\n\n```ts\nconst a')
    expect(container.querySelector('[data-slot=code-block]')?.textContent).toBe(
      'const a',
    )
    rerender(
      <Markdown>{'Veja:\n\n```ts\nconst a = 1\n```\n\n- item'}</Markdown>,
    )
    expect(container.querySelector('[data-slot=code-block]')?.textContent).toBe(
      'const a = 1',
    )
    expect(container.querySelector('li')?.textContent).toBe('item')
    rerender(<Markdown>{'**negrito pela me'}</Markdown>)
    expect(container.textContent).toBe('**negrito pela me')
  })

  it('HTML cru fica inerte, como texto', () => {
    const { container } = renderMd(
      'oi <img src=x onerror="alert(1)"> <script>alert(2)</script>\n\n<div onclick="x()">bloco</div>',
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('[onclick]')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">')
  })

  it('links: só http(s) e mailto, em outra aba', () => {
    renderMd(
      '[site](https://capricorn.dev) [mail](mailto:a@b.c) [mau](javascript:alert(1)) [rel](/x)',
    )
    const site = screen.getByRole('link', { name: 'site' })
    expect(site.getAttribute('href')).toBe('https://capricorn.dev')
    expect(site.getAttribute('target')).toBe('_blank')
    expect(site.getAttribute('rel')).toBe('noopener noreferrer')
    expect(
      screen.getByRole('link', { name: 'mail' }).getAttribute('href'),
    ).toBe('mailto:a@b.c')
    expect(screen.queryByRole('link', { name: 'mau' })).toBeNull()
    expect(screen.getByText('mau').tagName).toBe('SPAN')
    expect(screen.queryByRole('link', { name: 'rel' })).toBeNull()
  })

  it('imagem não carrega: fica o texto alternativo', () => {
    const { container } = renderMd(
      '![diagrama](https://x.test/a.png) ![](https://x.test/b.png)',
    )
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('diagrama')).toBeDefined()
  })

  it('código que cita arquivo e linha ganha o estilo de citação', () => {
    renderMd('Em `apps/web/src/a.tsx:12-20` e `README.md:3`, não `npm i`.')
    expect(screen.getByText('apps/web/src/a.tsx:12-20').className).toContain(
      'text-primary-text',
    )
    expect(screen.getByText('README.md:3').className).toContain(
      'text-primary-text',
    )
    expect(screen.getByText('npm i').className).toContain('font-mono')
  })

  it('tabela do GFM com alinhamento', () => {
    const { container } = renderMd(
      '| Pacote | Linhas |\n| :-- | --: |\n| auth | 120 |',
    )
    expect(screen.getByRole('table')).toBeDefined()
    expect(screen.getByRole('columnheader', { name: 'Pacote' })).toBeDefined()
    const cell = screen.getByRole('cell', { name: '120' })
    expect(cell.style.textAlign).toBe('right')
    expect(
      container
        .querySelector('[data-slot=table-container]')
        ?.getAttribute('data-variant'),
    ).toBe('outline')
  })
})

describe('safeUrl', () => {
  it('deixa http(s) e mailto; corta o resto', () => {
    expect(safeUrl('https://a.b')).toBe('https://a.b')
    expect(safeUrl('http://a.b')).toBe('http://a.b')
    expect(safeUrl('MAILTO:a@b.c')).toBe('MAILTO:a@b.c')
    expect(safeUrl('javascript:alert(1)')).toBeUndefined()
    expect(safeUrl('data:text/html,x')).toBeUndefined()
    expect(safeUrl('/relativo')).toBeUndefined()
  })
})

describe('isCitation', () => {
  it('caminho com extensão e linha', () => {
    expect(isCitation('apps/web/a.tsx:12')).toBe(true)
    expect(isCitation('@capricorn/auth/src/index.ts:1-9')).toBe(true)
    expect(isCitation('a.ts')).toBe(false)
    expect(isCitation('localhost:3000')).toBe(false)
    expect(isCitation('npm i')).toBe(false)
  })
})
