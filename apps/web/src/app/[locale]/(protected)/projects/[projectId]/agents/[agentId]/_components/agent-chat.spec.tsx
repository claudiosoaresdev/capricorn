import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useCurrentCompany } from '@/hooks/use-current-company'
import { api, ensureAccessToken } from '@/lib/api/client'
import type { ChatHistory, ChatMessage, PlanView } from '@/lib/api/types'
import { copyText } from '@/lib/clipboard'
import { apiError } from '@/testing/api-error'
import { sessionAs } from '@/testing/hire-fixtures'
import { at, planView, withTasks } from '@/testing/plan-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { AgentChat } from './agent-chat'

vi.mock('@/lib/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    defaults: { baseURL: 'https://api.test' },
  },
  ensureAccessToken: vi.fn(),
  refreshAccessToken: vi.fn(),
}))
vi.mock('@/hooks/use-current-company', () => ({ useCurrentCompany: vi.fn() }))
vi.mock('@/lib/clipboard', () => ({ copyText: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))

const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const currentCompany = vi.mocked(useCurrentCompany)
const copy = vi.mocked(copyText)
const fetchMock = vi.fn<typeof fetch>()

const base = '/companies/c1/projects/p1/agents/a1'
const company = {
  companyId: 'c1',
  name: 'Capricorn Labs',
  role: 'owner' as const,
  projectIds: [],
}

const now = new Date().toISOString()
const person = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  role: 'person',
  text: 'O que tem neste projeto?',
  status: 'done',
  runId: 'r1',
  createdAt: now,
  ...over,
})
const agent = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm2',
  role: 'agent',
  text: 'É um monorepo.',
  status: 'done',
  runId: 'r1',
  createdAt: now,
  ...over,
})

function history(
  messages: ChatMessage[],
  runner: ChatHistory['runner'] = { online: true, stoppedAgents: 0 },
): { data: ChatHistory } {
  return { data: { messages, runner } }
}

type Sent = { type: string; seq: number; payload?: Record<string, unknown> }

/** Corpo SSE com os eventos; fica aberto (execução em andamento) se `open`. */
function sse(events: Sent[], open = false) {
  const encoder = new TextEncoder()
  let push: (e: Sent) => void = () => {}
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      push = ({ type, seq, payload = {} }) =>
        controller.enqueue(
          encoder.encode(
            `event: ${type}\nid: ${seq}\ndata: ${JSON.stringify({ type, seq, ...payload })}\n\n`,
          ),
        )
      events.forEach(push)
      if (!open) controller.close()
    },
  })
  return {
    response: { ok: true, status: 200, body } as Response,
    push: (e: Sent) => push(e),
  }
}

function renderChat() {
  return renderWithProviders(
    <AgentChat projectId="p1" agentId="a1" agentName="Capri" />,
  )
}

const composer = () =>
  screen.getByPlaceholderText('Mensagem para Capri') as HTMLTextAreaElement

describe('AgentChat', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    copy.mockReset()
    fetchMock.mockReset()
    vi.mocked(ensureAccessToken).mockResolvedValue('tok')
    currentCompany.mockReturnValue({
      company,
      companies: [company],
      isLoading: false,
    })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('agent-chat shows offline banner', async () => {
    get.mockResolvedValue(
      history([person({ status: 'queued' })], {
        online: false,
        stoppedAgents: 2,
      }),
    )
    fetchMock.mockResolvedValue(sse([], true).response)
    renderChat()

    expect(
      await screen.findByText('Computador desligado · 2 agentes parados'),
    ).toBeDefined()
    expect(screen.getByText('A mensagem espera na fila')).toBeDefined()
    expect(
      screen.getByText('Na fila · entrega quando o computador voltar'),
    ).toBeDefined()
  })

  it('offline com um agente: singular', async () => {
    get.mockResolvedValue(history([], { online: false, stoppedAgents: 1 }))
    renderChat()

    expect(
      await screen.findByText('Computador desligado · 1 agente parado'),
    ).toBeDefined()
  })

  it('mostra a espera da Sua vez com o link e depois a decisão', async () => {
    get.mockResolvedValue(history([]))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    const tool = (seq: number, summary: string) => ({
      type: 'run.tool',
      seq,
      payload: { name: 'Bash', summary },
    })
    fetchMock.mockResolvedValueOnce(
      sse(
        [
          { type: 'run.started', seq: 0 },
          tool(1, 'Lendo README.md'),
          tool(2, 'Rodando git push x'),
          tool(3, 'Esperando a Sua vez · Rodando git push x'),
          tool(4, 'Esperando a Sua vez · Editando a.ts'),
          tool(5, 'Recusado · Editando a.ts — Quero revisar.'),
        ],
        true,
      ).response,
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())
    get.mockResolvedValue(history([person({ text: 'Olá', status: 'queued' })]))
    fireEvent.change(composer(), { target: { value: 'Olá' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    expect(await screen.findByText('Esperando a Sua vez')).toBeDefined()
    const link = screen.getByRole('link', { name: 'Abrir pedido' })
    expect(link.getAttribute('href')).toBe('/approvals?projectId=p1')
    // a linha comum igual à espera some; as outras ficam
    expect(screen.getAllByText('git push x')).toHaveLength(1)
    expect(screen.getByText('README.md')).toBeDefined()
    expect(screen.getByText('Recusado')).toBeDefined()
    expect(screen.getByText('Quero revisar.')).toBeDefined()
    expect(screen.getAllByRole('link', { name: 'Abrir pedido' })).toHaveLength(
      1,
    )
  })

  it('espera de execução parada fica neutra, sem link', async () => {
    get.mockResolvedValue(history([]))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    fetchMock.mockResolvedValueOnce(
      sse([
        { type: 'run.started', seq: 0 },
        {
          type: 'run.tool',
          seq: 1,
          payload: {
            name: 'Bash',
            summary: 'Esperando a Sua vez · Rodando ls',
          },
        },
        {
          type: 'run.finished',
          seq: 2,
          payload: { status: 'cancelled', text: '' },
        },
      ]).response,
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())
    get.mockResolvedValue(history([person({ text: 'Olá', status: 'queued' })]))
    fireEvent.change(composer(), { target: { value: 'Olá' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    const label = await screen.findByText('Esperando a Sua vez')
    expect(screen.queryByRole('link', { name: 'Abrir pedido' })).toBeNull()
    expect(label.className).toContain('text-text-muted')
    expect(label.className).not.toContain('text-warn-text')
    // o rótulo e o verbo não encolhem; só o alvo trunca (e mostra inteiro no title)
    expect(label.className).toContain('shrink-0')
    expect(label.className).not.toContain('truncate')
    expect(screen.getByText('· Rodando').className).toContain('shrink-0')
    const target = screen.getByText('ls')
    expect(target.className).toContain('truncate')
    expect(target.getAttribute('title')).toBe('ls')
  })

  it('Liberado aparece sem link', async () => {
    get.mockResolvedValue(history([]))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    fetchMock.mockResolvedValueOnce(
      sse(
        [
          { type: 'run.started', seq: 0 },
          {
            type: 'run.tool',
            seq: 1,
            payload: { name: 'Bash', summary: 'Liberado · WebSearch' },
          },
        ],
        true,
      ).response,
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())
    get.mockResolvedValue(history([person({ text: 'Olá', status: 'queued' })]))
    fireEvent.change(composer(), { target: { value: 'Olá' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    expect(await screen.findByText('Liberado')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Abrir pedido' })).toBeNull()
  })

  it('agent-chat sends on Enter and shows Parar while running', async () => {
    get.mockResolvedValue(history([]))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    const stream = sse(
      [
        { type: 'run.started', seq: 0 },
        {
          type: 'run.tool',
          seq: 1,
          payload: { name: 'Read', summary: 'Lendo README.md' },
        },
        {
          type: 'run.tool',
          seq: 2,
          payload: { name: 'WebSearch', summary: 'WebSearch' },
        },
        { type: 'run.delta', seq: 3, payload: { text: 'É um mono' } },
      ],
      true,
    )
    fetchMock.mockResolvedValueOnce(stream.response)
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())
    // depois do envio, a lista da API já traz a pergunta na fila
    get.mockResolvedValue(history([person({ text: 'Olá', status: 'queued' })]))

    fireEvent.change(composer(), { target: { value: '  Olá  ' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`${base}/messages`, { text: 'Olá' }),
    )
    expect(composer().value).toBe('')
    const stop = await screen.findByRole('button', { name: 'Parar' })
    expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull()
    // leitores de tela: a lista é um log que avisa as novas; a resposta ao vivo está ocupada
    const log = screen.getByRole('log', { name: 'Mensagens com Capri' })
    expect(log.getAttribute('aria-live')).toBe('polite')
    await waitFor(() =>
      expect(log.querySelector('[aria-busy="true"]')).not.toBeNull(),
    )
    expect(screen.getByText('README.md')).toBeDefined()
    expect(screen.getByText('Lendo')).toBeDefined()
    expect(screen.getByText(/É um mono/)).toBeDefined()
    expect(screen.getByText('esc parar')).toBeDefined()
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `https://api.test${base}/runs/r1/events?after=-1`,
    )

    // enquanto responde, Enter não manda outra
    fireEvent.change(composer(), { target: { value: 'outra' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })
    expect(post).toHaveBeenCalledTimes(1)

    post.mockResolvedValueOnce({ status: 202 })
    fireEvent.click(stop)
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`${base}/runs/r1/cancel`),
    )

    post.mockResolvedValueOnce({ status: 202 })
    fireEvent.keyDown(composer(), { key: 'Escape' })
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3))

    get.mockResolvedValue(
      history([person(), agent({ text: 'É um mono', status: 'failed' })]),
    )
    stream.push({
      type: 'run.finished',
      seq: 4,
      payload: { status: 'cancelled', text: 'É um mono' },
    })
    expect(
      await screen.findByText('Você parou · ficou o que já tinha chegado'),
    ).toBeDefined()
    // a última ferramenta fica como "Parou em", também depois da resposta gravada
    await waitFor(() => expect(get).toHaveBeenCalledTimes(4))
    expect(await screen.findByText('Parou em')).toBeDefined()
    expect(screen.getByText('README.md')).toBeDefined()
    expect(await screen.findByRole('button', { name: 'Enviar' })).toBeDefined()
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('Shift+Enter e mensagem vazia não enviam; o botão Enviar envia', async () => {
    get.mockResolvedValue(history([]))
    post.mockResolvedValueOnce({
      data: { messageId: 'm1', runId: 'r1', runner: 'online' },
    })
    fetchMock.mockResolvedValue(sse([], true).response)
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())

    fireEvent.keyDown(composer(), { key: 'Enter' })
    fireEvent.change(composer(), { target: { value: 'linha' } })
    fireEvent.keyDown(composer(), { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(composer(), { key: 'a' })
    fireEvent.keyDown(composer(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(composer(), { key: 'Escape' })
    expect(post).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`${base}/messages`, { text: 'linha' }),
    )
  })

  it('mostra o histórico: pergunta, resposta e o dia', async () => {
    get.mockResolvedValue(
      history([
        person({ createdAt: '2020-01-02T12:00:00.000Z', id: 'old' }),
        agent({ createdAt: '2020-01-02T12:00:05.000Z', id: 'old-a' }),
        person({ id: 'm3', runId: 'r2' }),
        agent({ id: 'm4', runId: 'r2', text: 'Resposta de hoje' }),
      ]),
    )
    renderChat()

    expect(await screen.findByText('Resposta de hoje')).toBeDefined()
    expect(screen.getAllByText('O que tem neste projeto?')).toHaveLength(2)
    expect(screen.getByText('Hoje')).toBeDefined()
    // um separador por dia
    expect(screen.getAllByRole('separator').length).toBeGreaterThanOrEqual(2)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('resposta do agente em markdown; a pergunta fica texto puro', async () => {
    get.mockResolvedValue(
      history([
        person({ text: '## não é título\n**nem negrito**' }),
        agent({
          text: '## Estrutura\n\n- **api** em `apps/api/src/main.ts:3`',
        }),
      ]),
    )
    renderChat()

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Estrutura' }),
    ).toBeDefined()
    expect(screen.getByText('api').tagName).toBe('STRONG')
    expect(screen.getByText('apps/api/src/main.ts:3').tagName).toBe('CODE')
    const asked = screen.getByText(/## não é título/)
    expect(asked.textContent).toBe('## não é título\n**nem negrito**')
    expect(asked.className).toContain('whitespace-pre-wrap')
  })

  it('ao vivo: cerca pela metade vira bloco e o cursor segue no fim', async () => {
    get.mockResolvedValue(history([person({ status: 'delivered' })]))
    const stream = sse([{ type: 'run.started', seq: 0 }], true)
    fetchMock.mockResolvedValueOnce(stream.response)
    renderChat()

    // nada chegou ainda: só o cursor
    await waitFor(() =>
      expect(document.querySelector('[data-live]')?.textContent).toBe('▍'),
    )
    stream.push({
      type: 'run.delta',
      seq: 1,
      payload: { text: 'Rode:\n\n```sh\nnpm' },
    })
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot=code-block]')?.textContent,
      ).toBe('npm'),
    )
    expect(document.querySelector('[data-live]')).not.toBeNull()
    stream.push({ type: 'run.delta', seq: 2, payload: { text: ' i\n```' } })
    stream.push({ type: 'run.delta', seq: 3, payload: { text: '\n\nPronto.' } })
    // o valor adiado alcança o texto inteiro; o cursor fica fora da leitura
    await waitFor(() =>
      expect(document.querySelector('[data-slot=markdown]')?.textContent).toBe(
        'Rode:\nnpm i\nPronto.',
      ),
    )
    expect(document.querySelector('[data-slot=code-block]')?.textContent).toBe(
      'npm i',
    )
    const cursor = screen.getByText('▍')
    expect(cursor.getAttribute('aria-hidden')).toBe('true')
    expect(cursor.previousElementSibling?.getAttribute('data-slot')).toBe(
      'markdown',
    )
  })

  it('pergunta na fila que já tem resposta não abre o acompanhamento', async () => {
    get.mockResolvedValue(
      history([person({ status: 'delivered' }), agent({ text: 'Pronta' })]),
    )
    renderChat()

    expect(await screen.findByText('Pronta')).toBeDefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('separador de ontem', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    get.mockResolvedValue(
      history([
        person({ createdAt: yesterday }),
        agent({ createdAt: yesterday }),
      ]),
    )
    renderChat()

    expect(await screen.findByText('Ontem')).toBeDefined()
  })

  it('ao recarregar com a resposta em andamento, volta a acompanhar', async () => {
    get.mockResolvedValue(history([person({ status: 'delivered' })]))
    fetchMock.mockResolvedValueOnce(
      sse(
        [
          { type: 'run.started', seq: 0 },
          { type: 'run.delta', seq: 1, payload: { text: 'continua' } },
        ],
        true,
      ).response,
    )
    renderChat()

    expect(await screen.findByText(/continua/)).toBeDefined()
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `https://api.test${base}/runs/r1/events?after=-1`,
    )
    expect(screen.getByText(/respondendo/)).toBeDefined()
  })

  it('projeto sem computador (409): explica e desliga o compositor', async () => {
    get.mockResolvedValue(history([]))
    post.mockRejectedValueOnce(
      apiError(
        409,
        'project_without_runner',
        {},
        {
          message: 'Abra este projeto no Capricorn de um computador.',
        },
      ),
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())

    fireEvent.change(composer(), { target: { value: 'oi' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    expect(
      await screen.findByText('Este projeto não está em nenhum computador'),
    ).toBeDefined()
    expect(
      screen.getByText('Abra este projeto no Capricorn de um computador.'),
    ).toBeDefined()
    const disabled = screen.getByPlaceholderText(
      'Abra o projeto num computador para conversar',
    )
    expect((disabled as HTMLTextAreaElement).disabled).toBe(true)
    expect(
      (screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })

  it('projeto sem computador (runner null): explica logo, sem faixa de desligado', async () => {
    get.mockResolvedValue(history([], null))
    renderChat()

    expect(
      await screen.findByText('Este projeto não está em nenhum computador'),
    ).toBeDefined()
    expect(screen.queryByText(/Computador desligado/)).toBeNull()
    const disabled = screen.getByPlaceholderText(
      'Abra o projeto num computador para conversar',
    )
    expect((disabled as HTMLTextAreaElement).disabled).toBe(true)
  })

  it('outra falha ao enviar: aviso de erro e o texto fica', async () => {
    get.mockResolvedValue(history([]))
    post.mockRejectedValueOnce(apiError(500, 'internal'))
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())

    fireEvent.change(composer(), { target: { value: 'oi' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    expect(await screen.findByRole('alert')).toBeDefined()
    expect(composer().value).toBe('oi')
  })

  it('402 no chat mostra Sem crédito e mantém o texto', async () => {
    get.mockImplementation(async (url: string) =>
      url === '/me' ? { data: sessionAs('owner') } : history([]),
    )
    post.mockRejectedValueOnce(
      apiError(
        402,
        'spending_limit_reached',
        {},
        {
          message:
            'Os agentes de Squad Lançamentos pararam: o limite do mês acabou.',
        },
      ),
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())

    fireEvent.change(composer(), { target: { value: 'Faz o briefing' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Sem crédito')
    expect(alert.textContent).toContain(
      'Os agentes de Squad Lançamentos pararam: o limite do mês acabou.',
    )
    const increase = await screen.findByRole('link', {
      name: 'Aumentar limite',
    })
    expect(increase.getAttribute('href')).toBe('/limits')
    expect(composer().value).toBe('Faz o briefing')

    // mandar de novo e dar certo tira o aviso
    post.mockResolvedValueOnce({ data: { messageId: 'm9', runId: 'r9' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('402 para Membro: Sem crédito sem Aumentar limite; sem mensagem, a padrão', async () => {
    const member = { ...company, role: 'member' as const, projectIds: ['p1'] }
    currentCompany.mockReturnValue({
      company: member,
      companies: [member],
      isLoading: false,
    })
    get.mockImplementation(async (url: string) =>
      url === '/me' ? { data: sessionAs('member', ['p1']) } : history([]),
    )
    post.mockRejectedValueOnce(
      apiError(402, 'spending_limit_reached', {}, { message: '' }),
    )
    renderChat()
    await waitFor(() => expect(get).toHaveBeenCalled())
    fireEvent.change(composer(), { target: { value: 'oi' } })
    fireEvent.keyDown(composer(), { key: 'Enter' })

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      'Os agentes pararam: o limite do mês acabou.',
    )
    await waitFor(() => expect(get).toHaveBeenCalledWith('/me'))
    expect(screen.queryByRole('link', { name: 'Aumentar limite' })).toBeNull()
  })

  it('sem login no claude: cartão com o comando, copiar e tentar de novo', async () => {
    get.mockResolvedValue(
      history([
        person({ status: 'failed' }),
        agent({
          status: 'failed',
          text: 'Faça login no Claude Code pelo terminal',
        }),
      ]),
    )
    post.mockResolvedValueOnce({
      data: { messageId: 'm5', runId: 'r5', runner: 'online' },
    })
    fetchMock.mockResolvedValue(sse([], true).response)
    copy.mockResolvedValueOnce(true)
    renderChat()

    expect(
      await screen.findByText('Faça login no Claude Code pelo terminal'),
    ).toBeDefined()
    expect(screen.getByText('claude auth login')).toBeDefined()
    expect(screen.getByText(/falhou/)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    await waitFor(() => expect(copy).toHaveBeenCalledWith('claude auth login'))
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`${base}/messages`, {
        text: 'O que tem neste projeto?',
      }),
    )
  })

  it('copiar que falha avisa', async () => {
    get.mockResolvedValue(
      history([
        agent({
          status: 'failed',
          text: 'Faça login no Claude Code pelo terminal',
        }),
      ]),
    )
    copy.mockResolvedValueOnce(false)
    renderChat()

    fireEvent.click(await screen.findByRole('button', { name: 'Copiar' }))

    expect(
      await screen.findByText('Não deu para copiar. Selecione e copie à mão.'),
    ).toBeDefined()
  })

  it('outra falha do runner: mostra o erro', async () => {
    get.mockResolvedValue(
      history([
        person({ status: 'failed' }),
        agent({ status: 'failed', text: 'Projeto não está neste computador' }),
      ]),
    )
    renderChat()

    expect(
      await screen.findByText('Projeto não está neste computador'),
    ).toBeDefined()
  })

  it('acompanhamento que falha sem erro do runner: aviso genérico', async () => {
    get.mockResolvedValue(history([person({ status: 'queued' })]))
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      body: null,
    } as Response)
    renderChat()

    expect(
      await screen.findByText('Não deu para acompanhar a resposta.'),
    ).toBeDefined()
  })

  it('falha ao carregar: tentar de novo', async () => {
    get.mockRejectedValueOnce(apiError(500, 'internal'))
    renderChat()

    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    get.mockResolvedValueOnce(
      history([agent({ text: 'voltou', runId: undefined })]),
    )
    fireEvent.click(retry)

    expect(await screen.findByText('voltou')).toBeDefined()
  })

  it('empresa do projeto: a que tem o projeto entre os seus', async () => {
    const other = { ...company, companyId: 'c2', projectIds: ['p1'] }
    currentCompany.mockReturnValue({
      company,
      companies: [company, other],
      isLoading: false,
    })
    get.mockResolvedValue(history([]))
    renderChat()

    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/companies/c2/projects/p1/agents/a1/messages',
        { params: { limit: 50 } },
      ),
    )
  })

  it('sem empresa (sessão carregando): compositor desligado', () => {
    currentCompany.mockReturnValue({
      company: null,
      companies: [],
      isLoading: true,
    })
    renderChat()

    expect(composer().disabled).toBe(true)
    expect(get).not.toHaveBeenCalled()
  })
  describe('recusa por falta de permissão', () => {
    const denied = (reason: string) =>
      sse(
        [
          { type: 'run.started', seq: 0 },
          {
            type: 'run.tool',
            seq: 1,
            payload: {
              name: 'Edit',
              summary: `Recusado · Editando a.ts — ${reason}`,
            },
          },
        ],
        true,
      ).response

    async function sendWith(
      role: 'owner' | 'admin' | 'member',
      reason: string,
    ) {
      const mine = { ...company, role, projectIds: ['p1'] }
      currentCompany.mockReturnValue({
        company: mine,
        companies: [mine],
        isLoading: false,
      })
      get.mockImplementation(async (url: string) =>
        url === '/me' ? { data: sessionAs(role, ['p1']) } : history([]),
      )
      post.mockResolvedValueOnce({
        data: { messageId: 'm1', runId: 'r1', runner: 'online' },
      })
      fetchMock.mockResolvedValueOnce(denied(reason))
      renderChat()
      await waitFor(() => expect(get).toHaveBeenCalled())
      get.mockImplementation(async (url: string) =>
        url === '/me'
          ? { data: sessionAs(role, ['p1']) }
          : history([person({ text: 'Olá', status: 'queued' })]),
      )
      fireEvent.change(composer(), { target: { value: 'Olá' } })
      fireEvent.keyDown(composer(), { key: 'Enter' })
      await screen.findByText(reason)
    }

    it.each(['owner', 'admin'] as const)(
      '%s vê o link para as permissões do projeto',
      async (role) => {
        await sendWith(role, 'Sem permissão neste projeto.')
        const link = await screen.findByRole('link', {
          name: 'Abrir permissões',
        })
        expect(link.getAttribute('href')).toBe(
          '/settings/companies/c1/permissions?projectId=p1',
        )
      },
    )

    it('Membro vê só o motivo', async () => {
      await sendWith('member', 'Sem permissão neste projeto.')
      await waitFor(() => expect(get).toHaveBeenCalledWith('/me'))
      expect(
        screen.queryByRole('link', { name: 'Abrir permissões' }),
      ).toBeNull()
    })

    it('recusa com outro motivo não mostra o link', async () => {
      await sendWith('owner', 'Quero revisar.')
      await waitFor(() => expect(get).toHaveBeenCalledWith('/me'))
      expect(
        screen.queryByRole('link', { name: 'Abrir permissões' }),
      ).toBeNull()
    })
  })

  describe('chat da Capri: plano', () => {
    const plansUrl = '/companies/c1/projects/p1/plans'

    function capriWith(
      plans: PlanView[],
      messages: ChatMessage[],
      search = '',
    ) {
      get.mockImplementation((url: string) =>
        Promise.resolve(url === plansUrl ? { data: plans } : history(messages)),
      )
      const onUrlUpdate = vi.fn()
      renderWithProviders(
        <AgentChat projectId="p1" agentId="a1" agentName="Capri" capri />,
        { searchParams: search, onUrlUpdate },
      )
      return { onUrlUpdate }
    }

    const conversation = [
      person({ text: 'Quero uma central de ajuda nova.' }),
      agent({ text: 'Quebrei em 5 tarefas.' }),
    ]

    it('rascunho: cartão sob a mensagem da execução, painel e o compositor de ajuste', async () => {
      capriWith([planView()], conversation)

      const card = await screen.findByText('Plano · Central de ajuda')
      const reply = screen.getByText('Quebrei em 5 tarefas.')
      expect(
        reply.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(
        screen.getByRole('complementary', { name: 'Painel do plano' }),
      ).toBeDefined()
      expect(screen.getByRole('tab', { name: 'Plano' })).toBeDefined()
      const box = screen.getByPlaceholderText(
        'Peça um ajuste no plano para Capri',
      )
      fireEvent.click(screen.getByRole('button', { name: 'Ajustar' }))
      expect(document.activeElement).toBe(box)
      expect(get).toHaveBeenCalledWith(plansUrl)
    })

    it('rodando: "Mandar recado…"; substituído recolhido com a hora do seguinte', async () => {
      const old = planView({
        id: 'old',
        status: 'replaced',
        createdAt: at(18, 20),
      })
      const other = planView({
        id: 'other',
        chatId: 'chat9',
        proposedByRunId: 'r9',
        createdAt: at(18, 22),
      })
      const current = planView({
        id: 'new',
        status: 'running',
        startedAt: at(18, 30),
        createdAt: at(18, 24),
      })
      capriWith([current, other, old], conversation)

      expect(await screen.findByText('substituído às 18h24')).toBeDefined()
      expect(
        screen.getByPlaceholderText(
          'Mandar recado para Capri sem parar o plano',
        ),
      ).toBeDefined()
      expect(screen.getByText('O plano começou · 18h30')).toBeDefined()
      // o painel mostra os do projeto sem os substituídos, o mais novo primeiro
      expect(
        screen.getByRole('button', { name: 'Escolher plano' }).textContent,
      ).toBe('1 de 2')
      // o plano de outra conversa não tem cartão aqui
      expect(screen.getAllByText('Plano · Central de ajuda')).toHaveLength(2)
    })

    it('?plan=<id> escolhe o plano do painel; o seletor grava tab e plan', async () => {
      const first = planView({
        id: 'pl-a',
        title: 'Busca nova',
        proposedByRunId: 'rx',
      })
      const second = planView({ id: 'pl-b', proposedByRunId: 'ry' })
      const { onUrlUpdate } = capriWith(
        [first, second],
        conversation,
        '?plan=pl-b',
      )
      expect(
        await screen.findByRole('heading', {
          level: 2,
          name: 'Central de ajuda',
        }),
      ).toBeDefined()
      fireEvent.pointerDown(
        screen.getByRole('button', { name: 'Escolher plano' }),
        { button: 0, ctrlKey: false },
      )
      fireEvent.click(
        await screen.findByRole('menuitemradio', { name: 'Busca nova' }),
      )
      await waitFor(() =>
        expect(onUrlUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ queryString: '?plan=pl-a&tab=plan' }),
        ),
      )
    })

    it('concluído: compositor normal; sem planos: sem painel', async () => {
      const done = withTasks(
        planView({
          status: 'completed',
          startedAt: at(18, 22),
          finishedAt: at(19, 47),
        }),
        {},
      )
      capriWith([done], conversation)
      expect(await screen.findByText('Plano · Central de ajuda')).toBeDefined()
      expect(screen.getByPlaceholderText('Mensagem para Capri')).toBeDefined()
    })

    it('cartão do plano fora do aviso do log; enviar pede os planos de novo', async () => {
      capriWith([], conversation)
      await screen.findByText('Quebrei em 5 tarefas.')
      await waitFor(() => expect(get).toHaveBeenCalledWith(plansUrl))
      const before = get.mock.calls.filter(([url]) => url === plansUrl).length
      post.mockResolvedValue({ data: { id: 'm9', runId: 'r9' } })
      fireEvent.change(screen.getByPlaceholderText('Mensagem para Capri'), {
        target: { value: 'Faz um plano' },
      })
      fireEvent.keyDown(screen.getByPlaceholderText('Mensagem para Capri'), {
        key: 'Enter',
      })
      await waitFor(() =>
        expect(
          get.mock.calls.filter(([url]) => url === plansUrl).length,
        ).toBeGreaterThan(before),
      )
    })

    it('o item do plano no log não é lido de novo a cada consulta', async () => {
      capriWith([planView()], conversation)
      const card = await screen.findByText('Plano · Central de ajuda')
      expect(
        card
          .closest('[data-slot="message-scroller-item"]')
          ?.getAttribute('aria-live'),
      ).toBe('off')
    })

    it('a resposta que termina pede os planos de novo', async () => {
      get.mockImplementation((url: string) =>
        Promise.resolve(
          url === plansUrl
            ? { data: [] }
            : history([person({ status: 'delivered', runId: 'r2' })]),
        ),
      )
      fetchMock.mockResolvedValue(
        sse([
          { type: 'run.started', seq: 1 },
          {
            type: 'run.finished',
            seq: 2,
            payload: { status: 'completed', text: 'Pronto.' },
          },
        ]).response,
      )
      renderWithProviders(
        <AgentChat projectId="p1" agentId="a1" agentName="Capri" capri />,
      )
      await waitFor(() =>
        expect(
          get.mock.calls.filter(([url]) => url === plansUrl).length,
        ).toBeGreaterThan(1),
      )
    })

    it('sem planos não há painel; fora da Capri nem pede os planos', async () => {
      capriWith([], conversation)
      await screen.findByText('Quebrei em 5 tarefas.')
      await waitFor(() => expect(get).toHaveBeenCalledWith(plansUrl))
      expect(screen.queryByRole('complementary')).toBeNull()
    })
  })

  it('outro agente: não pede os planos', async () => {
    get.mockResolvedValue(history([person(), agent()]))
    renderChat()
    await screen.findByText('É um monorepo.')
    expect(get).not.toHaveBeenCalledWith('/companies/c1/projects/p1/plans')
  })
})
