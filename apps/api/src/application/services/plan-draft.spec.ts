import { describe, expect, it } from 'vitest'

import { draftTasks, fichaPathOf } from './plan-draft.js'

describe('fichaPathOf', () => {
  it('is the ficha of the plan slug', () => {
    expect(fichaPathOf('central-de-ajuda')).toBe(
      'docs/funcionalidades/central-de-ajuda.md',
    )
  })
})

describe('draftTasks', () => {
  it('verify depends on every work task when none depends on another', () => {
    const tasks = draftTasks(
      {
        title: 'Dois',
        summary: '',
        estimateUsd: 1,
        estimateMinutes: 5,
        tasks: [
          { n: 1, title: 'A', acceptance: 'a', squadId: 's1', dependsOn: [] },
          { n: 2, title: 'B', acceptance: 'b', squadId: 's2', dependsOn: [] },
        ],
      },
      'dois',
    )

    expect(tasks.slice(2)).toEqual([
      {
        n: 3,
        kind: 'verify',
        title: 'Verificar os critérios',
        acceptance: '1. A: a\n2. B: b',
        dependsOn: [1, 2],
      },
      {
        n: 4,
        kind: 'document',
        title: 'Documentar',
        acceptance: 'Ficha docs/funcionalidades/dois.md escrita',
        dependsOn: [3],
      },
    ])
  })
})
