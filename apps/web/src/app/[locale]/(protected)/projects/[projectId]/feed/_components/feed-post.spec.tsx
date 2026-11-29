import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { feedPost, paperPosts } from '@/testing/feed-fixtures'
import { at } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { FeedPost, TaskStatusChip } from './feed-post'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

const byId = (id: string) =>
  paperPosts().find((post) => post.id === id) as ReturnType<typeof feedPost>

function renderPost(post = feedPost(), mentioned?: string[], meId?: string) {
  return renderWithProviders(
    <FeedPost post={post} projectId="p 1" mentioned={mentioned} meId={meId} />,
  )
}

describe('FeedPost', () => {
  it('system é uma linha com a hora', () => {
    renderPost(byId('p-system'))
    expect(
      screen.getByText(
        'Capri criou a tarefa no plano · aceite: "instalar" acha "instalação" · 18h22',
      ),
    ).toBeDefined()
  })

  it('handoff é uma linha com a seta', () => {
    renderPost(byId('p-handoff'))
    expect(
      screen.getByText(
        'Capri passou a tarefa para Vex, líder do Squad Busca · 18h22',
      ),
    ).toBeDefined()
  })

  it('message: nome, rank, hora e @menções destacadas', () => {
    renderPost(feedPost({ text: 'Fala @Nyx, tudo certo?' }))
    expect(screen.getByText('Vex')).toBeDefined()
    expect(screen.getByText('Especialista')).toBeDefined()
    expect(screen.getByText('18h24')).toBeDefined()
    expect(screen.getByText('@Nyx').className).toContain('text-primary-text')
  })

  it('help_request: fundo info, "Pedido de ajuda → {squad}" e quem decide', () => {
    renderPost(byId('p-help'))
    expect(screen.getByText('Pedido de ajuda → Squad Docs')).toBeDefined()
    expect(
      screen.getByText('Quem decide é o líder do Squad Docs.'),
    ).toBeDefined()
    expect(screen.queryByText('Especialista')).toBeNull()
  })

  it('help_request sem squad: só "Pedido de ajuda"', () => {
    renderPost({ ...byId('p-help'), targetSquad: null })
    expect(screen.getByText('Pedido de ajuda')).toBeDefined()
    expect(screen.queryByText(/Quem decide/)).toBeNull()
  })

  it('decision e report levam os selos', () => {
    renderPost(byId('p-decision'))
    expect(screen.getByText('Decisão')).toBeDefined()
    renderPost(byId('p-report'))
    expect(screen.getByText('Relato ao líder')).toBeDefined()
  })

  it('approval: "Sua vez", o pedido e "Abrir em Sua vez →" para a Sua vez do projeto', () => {
    renderPost(byId('p-approval'))
    expect(screen.getByText('Sua vez')).toBeDefined()
    expect(
      screen.getByText('Vex pediu para rodar pnpm add @orama/stemmers'),
    ).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: 'Abrir em Sua vez →' })
        .getAttribute('href'),
    ).toBe('/approvals?projectId=p%201&approval=ap1')
  })

  it('approval sem o id do pedido: abre a Sua vez do projeto', () => {
    renderPost({ ...byId('p-approval'), approvalId: null })
    expect(
      screen
        .getByRole('link', { name: 'Abrir em Sua vez →' })
        .getAttribute('href'),
    ).toBe('/approvals?projectId=p%201')
  })

  it('agente que saiu: "Agente" com rosto neutro', () => {
    renderPost(feedPost({ author: { kind: 'agent', agent: null } }))
    expect(screen.getByText('Agente')).toBeDefined()
  })

  it('autor sistema num post que não é system vira linha', () => {
    renderPost(feedPost({ author: { kind: 'system' }, text: 'Aviso' }))
    expect(screen.getByText('Aviso · 18h24')).toBeDefined()
  })

  it('pessoa: balão à direita e "✓ Virou mensagem para {agente}" por menção', () => {
    renderPost(
      feedPost({
        author: { kind: 'person', userId: 'u2', name: 'Claudio' },
        text: '@Vex, prioriza os termos de instalação.',
        createdAt: at(18, 31),
      }),
      ['Vex'],
    )
    expect(screen.getByText('Claudio')).toBeDefined()
    expect(screen.getByText('18h31')).toBeDefined()
    expect(screen.getByText('@Vex')).toBeDefined()
    const note = screen.getByText(/Virou mensagem para/)
    expect(note.textContent).toBe(
      'Virou mensagem para Vex · entra no próximo turno dele',
    )
  })

  it('pessoa sem menção: sem a nota', () => {
    renderPost(
      feedPost({ author: { kind: 'person', userId: null, name: 'Ana' } }),
      undefined,
      'u1',
    )
    expect(screen.queryByText(/Virou mensagem/)).toBeNull()
    expect(screen.getByText('Ana')).toBeDefined()
  })

  it('o post de quem lê mostra "Você" (Paper RDO)', () => {
    renderPost(
      feedPost({ author: { kind: 'person', userId: 'u1', name: 'Ana' } }),
      undefined,
      'u1',
    )
    expect(screen.getByText('Você')).toBeDefined()
    expect(screen.queryByText('Ana')).toBeNull()
  })
})

describe('TaskStatusChip', () => {
  it('mostra o status com a cor do estado', () => {
    renderWithProviders(
      <>
        <TaskStatusChip status="working" />
        <TaskStatusChip status="pending" />
        <TaskStatusChip status="waiting_leader" />
        <TaskStatusChip status="failed" />
        <TaskStatusChip status="cancelled" />
      </>,
    )
    expect(screen.getByText('Trabalhando').className).toContain(
      'text-live-text',
    )
    expect(screen.getByText('Esperando').className).toContain('text-info')
    expect(screen.getByText('Sem líder').className).toContain('text-warn-text')
    expect(screen.getByText('Falhou').className).toContain('text-danger-text')
    expect(screen.getByText('Cancelado').className).toContain('text-text-muted')
  })

  it('pessoa sem menção (enviado agora): o aviso e "Chamar @{agente}"', () => {
    const onCall = vi.fn()
    renderWithProviders(
      <FeedPost
        post={feedPost({
          author: { kind: 'person', userId: 'u1', name: 'Ana' },
          text: 'Prioriza os termos de instalação.',
        })}
        projectId="p1"
        noMention={{ agent: 'Vex', onCall }}
      />,
    )
    expect(
      screen.getByText(
        'Nenhum agente foi chamado. Para um agente responder, mencione com @.',
      ),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Chamar @Vex' }))
    expect(onCall).toHaveBeenCalledWith('Vex')
  })

  it('sem menção e sem a quem chamar: só o aviso', () => {
    renderWithProviders(
      <FeedPost
        post={feedPost({
          author: { kind: 'person', userId: 'u1', name: 'Ana' },
        })}
        projectId="p1"
        noMention={{}}
      />,
    )
    expect(screen.getByText(/Nenhum agente foi chamado/)).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
