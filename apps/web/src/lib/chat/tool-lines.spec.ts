import { describe, expect, it } from 'vitest'

import { toToolLines } from './tool-lines'

const tool = (summary: string) => ({ name: 'Bash', summary })

describe('toToolLines', () => {
  it('linhas comuns passam como estão', () => {
    expect(toToolLines([tool('Lendo a.ts'), tool('WebSearch')])).toEqual([
      { kind: 'plain', summary: 'Lendo a.ts' },
      { kind: 'plain', summary: 'WebSearch' },
    ])
  })

  it('a espera esconde a linha comum igual logo antes', () => {
    expect(
      toToolLines([
        tool('Rodando git push x'),
        tool('Esperando a Sua vez · Rodando git push x'),
      ]),
    ).toEqual([{ kind: 'waiting', summary: 'Rodando git push x' }])
  })

  it('a espera mantém a linha comum de outra ação', () => {
    expect(
      toToolLines([
        tool('Lendo a.ts'),
        tool('Esperando a Sua vez · Rodando git push x'),
      ]),
    ).toHaveLength(2)
    expect(toToolLines([tool('Esperando a Sua vez · Editando a.ts')])).toEqual([
      { kind: 'waiting', summary: 'Editando a.ts' },
    ])
  })

  it('Liberado substitui a espera igual', () => {
    expect(
      toToolLines([
        tool('Rodando git push x'),
        tool('Esperando a Sua vez · Rodando git push x'),
        tool('Liberado · Rodando git push x'),
        tool('Lendo b.ts'),
      ]),
    ).toEqual([
      { kind: 'allowed', summary: 'Rodando git push x' },
      { kind: 'plain', summary: 'Lendo b.ts' },
    ])
  })

  it('Recusado traz o motivo depois do último " — "', () => {
    expect(
      toToolLines([
        tool('Esperando a Sua vez · Rodando echo a — b'),
        tool('Recusado · Rodando echo a — b — Quero revisar antes.'),
      ]),
    ).toEqual([
      {
        kind: 'denied',
        summary: 'Rodando echo a — b',
        reason: 'Quero revisar antes.',
      },
    ])
  })

  it('pedidos em paralelo: a decisão substitui a espera mais recente com o mesmo resumo', () => {
    expect(
      toToolLines([
        tool('Esperando a Sua vez · Rodando git push x'),
        tool('Esperando a Sua vez · Editando a.ts'),
        tool('Liberado · Rodando git push x'),
      ]),
    ).toEqual([
      { kind: 'allowed', summary: 'Rodando git push x' },
      { kind: 'waiting', summary: 'Editando a.ts' },
    ])
    // duas esperas iguais: cada decisão fecha a mais recente ainda aberta
    expect(
      toToolLines([
        tool('Esperando a Sua vez · Rodando a'),
        tool('Esperando a Sua vez · Rodando a'),
        tool('Recusado · Rodando a — Não.'),
        tool('Liberado · Rodando a'),
      ]),
    ).toEqual([
      { kind: 'allowed', summary: 'Rodando a' },
      { kind: 'denied', summary: 'Rodando a', reason: 'Não.' },
    ])
  })

  it('recusa imediata toma o lugar da linha comum anterior com o mesmo resumo', () => {
    expect(
      toToolLines([
        tool('Rodando git status'),
        tool('Recusado · Rodando git status — Sem permissão neste projeto.'),
        tool('Rodando ls'),
        tool('Recusado · Rodando outra — Sem permissão neste projeto.'),
        tool('Liberado · Rodando ls'),
      ]),
    ).toEqual([
      {
        kind: 'denied',
        summary: 'Rodando git status',
        reason: 'Sem permissão neste projeto.',
      },
      { kind: 'plain', summary: 'Rodando ls' },
      {
        kind: 'denied',
        summary: 'Rodando outra',
        reason: 'Sem permissão neste projeto.',
      },
      { kind: 'allowed', summary: 'Rodando ls' },
    ])
  })

  it('Recusado sem motivo não tem reason', () => {
    expect(toToolLines([tool('Recusado · Rodando git push x')])).toEqual([
      { kind: 'denied', summary: 'Rodando git push x' },
    ])
  })

  it('decisão sem espera igual antes fica como linha própria', () => {
    expect(
      toToolLines([
        tool('Esperando a Sua vez · Rodando a'),
        tool('Liberado · Rodando b'),
      ]),
    ).toEqual([
      { kind: 'waiting', summary: 'Rodando a' },
      { kind: 'allowed', summary: 'Rodando b' },
    ])
  })
})
