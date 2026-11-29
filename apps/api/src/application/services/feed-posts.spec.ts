import { describe, expect, it } from 'vitest'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import {
  permissionPostText,
  systemPostText,
  threadOfTask,
} from './feed-posts.js'

describe('systemPostText', () => {
  it('writes each system post with the exact pt-BR text', () => {
    expect(systemPostText.taskCreated('A página abre')).toBe(
      'Capri criou a tarefa no plano · aceite: A página abre',
    )
    expect(systemPostText.handoffToLeader('Iara', 'Lançamentos')).toBe(
      'Capri passou a tarefa para Iara, líder do Lançamentos',
    )
    expect(systemPostText.handoffSubtask('Iara', 'Tela', 'Vex')).toBe(
      'Iara passou "Tela" para Vex',
    )
    expect(systemPostText.planStarted('Central de ajuda', 4)).toBe(
      'Plano Central de ajuda começou · 4 threads abertas',
    )
    expect(systemPostText.waitingLeader).toBe(
      'Ninguém neste squad pode liderar. A tarefa espera até ter líder.',
    )
    expect(systemPostText.waitingReviewer).toBe(
      'Sem revisor: ninguém Especialista ou acima ficou de fora das entregas. A tarefa espera.',
    )
    expect(systemPostText.pausedNoApproval('Vex')).toBe(
      'Ninguém liberou o comando do Vex em 24 h',
    )
    expect(systemPostText.failed('Tela', 2)).toBe(
      'Tela falhou depois de 2 tentativas',
    )
    expect(systemPostText.failedReworks('Tela', 3)).toBe(
      'Tela falhou depois de 3 reprovas',
    )
    expect(systemPostText.verifiedBy('Sage')).toBe('verificou Sage')
    expect(systemPostText.planCancelled('Dona')).toBe(
      'Plano cancelado por Dona',
    )
  })
})

describe('permissionPostText', () => {
  const request = {
    requestKey: 'k',
    action: 'PUSH' as const,
    toolName: 'Bash',
    command: 'git push origin main',
    path: null,
  }

  it('command: "{agente} pediu para rodar {comando}"', () => {
    expect(permissionPostText('Vex', request)).toBe(
      'Vex pediu para rodar git push origin main',
    )
    expect(
      permissionPostText('Vex', {
        ...request,
        action: 'RUN_COMMAND',
        command: 'npm test',
      }),
    ).toBe('Vex pediu para rodar npm test')
  })

  it('an empty (or blank) command counts as no command', () => {
    for (const command of ['', '   ']) {
      expect(
        permissionPostText('Vex', {
          ...request,
          action: 'EDIT',
          toolName: 'Edit',
          command,
          path: 'src/a.ts',
        }),
      ).toBe('Vex pediu para editar src/a.ts')
    }
    expect(
      permissionPostText('Vex', {
        ...request,
        action: 'RUN_COMMAND',
        toolName: 'Bash',
        command: '',
        path: '',
      }),
    ).toBe('Vex pediu para rodar Bash')
  })

  it('without command: the action verb and the path, else the tool', () => {
    expect(
      permissionPostText('Vex', {
        ...request,
        action: 'EDIT',
        toolName: 'Edit',
        command: null,
        path: 'src/a.ts',
      }),
    ).toBe('Vex pediu para editar src/a.ts')
    expect(
      permissionPostText('Vex', {
        ...request,
        action: 'READ',
        toolName: 'Read',
        command: null,
        path: 'docs/x.md',
      }),
    ).toBe('Vex pediu para ler docs/x.md')
    expect(
      permissionPostText('Vex', {
        ...request,
        action: 'RUN_COMMAND',
        toolName: 'WebFetch',
        command: null,
      }),
    ).toBe('Vex pediu para rodar WebFetch')
    expect(permissionPostText('Vex', { ...request, command: null })).toBe(
      'Vex pediu para fazer push com Bash',
    )
    expect(
      permissionPostText('Vex', { ...request, action: 'MERGE', command: null }),
    ).toBe('Vex pediu para fazer merge com Bash')
  })
})

describe('threadOfTask', () => {
  it('is the thread of the top task, created once', async () => {
    const repos = createInMemoryAgentRepositories()
    const plan = await repos.plans.createDraft({
      companyId: 'acme',
      projectId: 'p1',
      chatId: 'chat-1',
      proposedByRunId: 'run-1',
      slug: 'ajuda',
      title: 'Ajuda',
      summary: '',
      estimateUsd: 1,
      estimateMinutes: 10,
      createdByUserId: 'user-ana',
      tasks: [
        { id: 't1', n: 1, kind: 'work', title: 'Tela', acceptance: 'Abre' },
      ],
    })
    const [sub] = await repos.plans.createSubtasks('t1', [
      { title: 'Botão', detail: '', assigneeId: 'agent-1' },
    ])
    const top = repos.data.tasks.get('t1')!

    const fromTop = await threadOfTask(repos, top)
    const fromSub = await threadOfTask(repos, sub!)

    expect(fromSub).toEqual(fromTop)
    expect(fromTop).toMatchObject({
      companyId: 'acme',
      projectId: 'p1',
      taskId: 't1',
    })
    expect(repos.data.feedThreads.size).toBe(1)
    expect(plan.id).toBe(top.planId)
  })

  it('is null when the plan is gone', async () => {
    const repos = createInMemoryAgentRepositories()

    expect(
      await threadOfTask(repos, { id: 't9', planId: 'nope', parentId: null }),
    ).toBeNull()
  })
})
