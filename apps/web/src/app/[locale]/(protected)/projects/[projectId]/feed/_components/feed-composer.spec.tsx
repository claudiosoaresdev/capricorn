import { createRef } from 'react'

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { capriMentionable, mentionable } from '@/testing/feed-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { FeedComposer, type FeedComposerHandle } from './feed-composer'

const agents = [
  capriMentionable,
  mentionable(),
  mentionable({
    agentId: 'vex',
    name: 'Vex',
    squadName: 'Squad Busca',
    status: 'working',
  }),
]

function renderComposer({
  onSend = vi.fn(async () => true),
  mentionables = agents,
  initialText,
  onTextChange,
  onMentionOpen,
}: {
  onSend?: (text: string) => Promise<boolean>
  mentionables?: typeof agents
  initialText?: string
  onTextChange?: (text: string) => void
  onMentionOpen?: () => void
} = {}) {
  renderWithProviders(
    <FeedComposer
      placeholder="Escreva na thread · use @ para falar com um agente"
      context="Tarefa 2 · Busca em português"
      mentionables={mentionables}
      onSend={onSend}
      initialText={initialText}
      onTextChange={onTextChange}
      onMentionOpen={onMentionOpen}
    />,
  )
  const input = screen.getByRole('combobox', {
    name: 'Escreva na thread · use @ para falar com um agente',
  }) as HTMLTextAreaElement
  return { input, onSend }
}

const option = (index: number) =>
  screen.getAllByRole('option')[index] as HTMLElement

const type = (input: HTMLTextAreaElement, value: string) =>
  fireEvent.change(input, {
    target: { value, selectionStart: value.length },
  })

describe('FeedComposer', () => {
  beforeAll(() => {
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('placeholder, o chip "Em {contexto}" e a dica de envio', () => {
    renderComposer()
    expect(screen.getByText('Em')).toBeDefined()
    expect(screen.getByText('Tarefa 2 · Busca em português')).toBeDefined()
    expect(screen.getByText('⏎ enviar')).toBeDefined()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('"@" abre "AGENTES DESTE PROJETO" com os mencionáveis e a dica', () => {
    const { input } = renderComposer()
    type(input, '@')
    const list = screen.getByRole('listbox', { name: 'Agentes deste projeto' })
    expect(screen.getByText('AGENTES DESTE PROJETO')).toBeDefined()
    const options = within(list).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      'CapriDiretoria⏎',
      'MikaSquad Interface · esperando⏎',
      'VexSquad Busca · trabalhando⏎',
    ])
    expect(option(0).getAttribute('aria-selected')).toBe('true')
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(
      screen.getByText(
        'A menção vira mensagem para o agente e fica nesta thread.',
      ),
    ).toBeDefined()
  })

  it('filtra pelo começo do nome e Enter escolhe: "@Mika " no texto', () => {
    const { input, onSend } = renderComposer()
    type(input, 'Oi @mi')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input.value).toBe('Oi @Mika ')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('setas mudam o destaque, Tab escolhe; clicar também escolhe', () => {
    const { input } = renderComposer()
    type(input, '@')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(option(2).getAttribute('aria-selected')).toBe('true')
    expect(input.getAttribute('aria-activedescendant')).toBe(option(2).id)
    // dá a volta nas duas pontas
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(option(0).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(option(2).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'Tab' })
    expect(input.value).toBe('@Mika ')
    type(input, '@Mika e @')
    const vex = screen.getByRole('option', { name: /Vex/ })
    // apertar o botão não tira o foco do campo
    expect(fireEvent.mouseDown(vex)).toBe(false)
    fireEvent.click(vex)
    expect(input.value).toBe('@Mika e @Vex ')
  })

  it('Esc fecha a lista; sem nome que bata, a lista não aparece', () => {
    const { input } = renderComposer()
    type(input, '@')
    // outra tecla com a lista aberta segue para o campo
    fireEvent.keyDown(input, { key: 'a' })
    expect(screen.getByRole('listbox')).toBeDefined()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    type(input, '@zz')
    expect(screen.queryByRole('listbox')).toBeNull()
    type(input, 'email@x')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('só a Capri: o vazio da Task 17 no lugar da dica', () => {
    const { input } = renderComposer({ mentionables: [capriMentionable] })
    type(input, '@')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(
      screen.getByText('Nenhum agente com tarefa neste projeto ainda'),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Os agentes aparecem aqui quando ganham uma tarefa num plano. Por enquanto, fale com a Capri.',
      ),
    ).toBeDefined()
    expect(screen.queryByText(/A menção vira mensagem/)).toBeNull()
  })

  it('Enter envia o texto aparado e limpa; Shift+Enter e texto vazio não enviam', async () => {
    const { input, onSend } = renderComposer()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).not.toHaveBeenCalled()
    type(input, '  oi pessoal  ')
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('oi pessoal')
    await waitFor(() => expect(input.value).toBe(''))
  })

  it('o botão envia; falha mantém o texto; dois Enter seguidos enviam uma vez', async () => {
    let resolve: (ok: boolean) => void = () => {}
    const onSend = vi.fn(() => new Promise<boolean>((done) => (resolve = done)))
    const { input } = renderComposer({ onSend })
    type(input, 'oi')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledTimes(1)
    resolve(false)
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    )
    expect(input.value).toBe('oi')
  })

  it('Enter durante composição (IME) não envia', () => {
    const { input, onSend } = renderComposer()
    type(input, 'oi')
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(onSend).not.toHaveBeenCalled()
  })

  it('rascunho: começa pelo texto dado e avisa cada mudança', () => {
    const onTextChange = vi.fn()
    const { input } = renderComposer({ initialText: 'meio', onTextChange })
    expect(input.value).toBe('meio')
    type(input, 'meio escrito')
    expect(onTextChange).toHaveBeenLastCalledWith('meio escrito')
  })

  it('abrir a lista do @ avisa uma vez (para pedir os agentes de novo)', () => {
    const onMentionOpen = vi.fn()
    const { input } = renderComposer({ onMentionOpen })
    type(input, 'oi')
    expect(onMentionOpen).not.toHaveBeenCalled()
    type(input, 'oi @')
    type(input, 'oi @V')
    expect(onMentionOpen).toHaveBeenCalledTimes(1)
  })

  it('Enter compondo (IME) com a lista aberta não escolhe', () => {
    const { input } = renderComposer()
    type(input, '@')
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(input.value).toBe('@')
    expect(screen.getByRole('listbox')).toBeDefined()
  })

  it('o ponteiro sobre um agente muda o destaque', () => {
    const { input } = renderComposer()
    type(input, '@')
    fireEvent.pointerMove(screen.getByRole('option', { name: /Vex/ }))
    expect(option(2).getAttribute('aria-selected')).toBe('true')
    expect(input.getAttribute('aria-activedescendant')).toBe(option(2).id)
  })

  it('mover o cursor para fora da menção fecha a lista', () => {
    const { input } = renderComposer()
    type(input, '@ oi')
    expect(screen.queryByRole('listbox')).toBeNull()
    input.setSelectionRange(1, 1)
    fireEvent.click(input)
    expect(screen.getByRole('listbox')).toBeDefined()
    input.setSelectionRange(4, 4)
    fireEvent.keyUp(input, { key: 'ArrowRight' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('insertMention: põe "@Nome " no fim do texto e foca o campo', () => {
    const ref = createRef<FeedComposerHandle>()
    const onTextChange = vi.fn()
    renderWithProviders(
      <FeedComposer
        ref={ref}
        placeholder="Escreva"
        context="Geral"
        mentionables={agents}
        onSend={vi.fn(async () => true)}
        onTextChange={onTextChange}
      />,
    )
    const input = screen.getByRole('combobox') as HTMLTextAreaElement
    act(() => ref.current!.insertMention('Vex'))
    expect(input.value).toBe('@Vex ')
    expect(document.activeElement).toBe(input)
    fireEvent.change(input, { target: { value: '@Vex oi' } })
    act(() => ref.current!.insertMention('Pip'))
    expect(input.value).toBe('@Vex oi @Pip ')
    expect(onTextChange).toHaveBeenLastCalledWith('@Vex oi @Pip ')
    // a lista do @ não abre: o nome já está completo
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
