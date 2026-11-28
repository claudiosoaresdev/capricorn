import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_PROJECT_PERMISSIONS,
  type FolderInspection,
} from '@capricorn/agents'

import type { RunnerRequestView } from '@/lib/api/types'
import { createProject, listProjects } from '@/services/projects.service'
import {
  createRunnerRequest,
  getMyRunner,
  getRunnerRequest,
} from '@/services/runner.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { sessionAs } from '@/testing/hire-fixtures'
import { projectItem, threeProjects } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { OpenProjectDialog } from './open-project-dialog'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const nav = vi.hoisted(() => ({
  pathname: '/',
  params: {} as Record<string, string>,
  push: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useParams: () => nav.params }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/projects.service', () => ({
  listProjects: vi.fn(),
  createProject: vi.fn(),
}))
vi.mock('@/services/runner.service', () => ({
  getMyRunner: vi.fn(),
  createRunnerRequest: vi.fn(),
  getRunnerRequest: vi.fn(),
}))
const session = vi.mocked(getCurrentUser)
const list = vi.mocked(listProjects)
const create = vi.mocked(createProject)
const myRunner = vi.mocked(getMyRunner)
const request = vi.mocked(createRunnerRequest)
const poll = vi.mocked(getRunnerRequest)

const runner = { id: 'r1', name: 'MacBook da Ana', online: true as const }

const inspection = (
  over: Partial<FolderInspection> = {},
): FolderInspection => ({
  path: '/Users/ana/code/payments',
  name: 'payments',
  readable: true,
  git: {
    branch: 'main',
    remote: 'git@github.com:capricorn/payments.git',
    changed: 0,
  },
  stack: ['NestJS', 'TypeScript', 'Postgres'],
  monorepo: null,
  commands: ['start:dev', 'test', 'lint'],
  rules: ['CLAUDE.md'],
  featureDocs: false,
  secrets: ['.env'],
  existingProjectId: null,
  ...over,
})

const view = (over: Partial<RunnerRequestView>): RunnerRequestView => ({
  id: 'rq',
  kind: 'pick',
  status: 'done',
  result: null,
  error: null,
  ...over,
})

const conflict = (data: object) =>
  new AxiosError('409', 'ERR', undefined, undefined, {
    status: 409,
    statusText: 'Conflict',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data,
  })

/** Cada pedido criado ganha um id; `answers` diz o que a consulta devolve. */
function runnerAnswers(answers: Record<string, RunnerRequestView>) {
  let next = 0
  request.mockImplementation(async (_, input) => `${input.kind}-${++next}`)
  poll.mockImplementation(async (_, id) => {
    const answer = answers[id]
    if (!answer) return new Promise(() => {})
    return answer
  })
}

function renderDialog(onOpenChange = vi.fn()) {
  const result = renderWithProviders(
    <OpenProjectDialog open onOpenChange={onOpenChange} />,
  )
  return { ...result, onOpenChange }
}

const continueButton = () => screen.getByRole('button', { name: 'Continuar' })
const pathField = () =>
  screen.getByRole<HTMLInputElement>('textbox', { name: 'Caminho da pasta' })

async function typePath(path: string) {
  await waitFor(() => expect(myRunner).toHaveBeenCalled())
  fireEvent.change(pathField(), { target: { value: path } })
}

async function toDetection(answer: FolderInspection = inspection()) {
  runnerAnswers({ 'inspect-1': view({ kind: 'inspect', result: answer }) })
  renderDialog()
  await typePath(answer.path)
  await waitFor(() =>
    expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
  )
  fireEvent.click(continueButton())
}

describe('OpenProjectDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.mockResolvedValue(sessionAs('owner'))
    list.mockResolvedValue(threeProjects())
    myRunner.mockResolvedValue(runner)
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
    nav.pathname = '/'
    nav.params = {}
  })

  /** Janela aberta numa tela do projeto web-app (p1). */
  function onProjectPage() {
    nav.pathname = '/projects/p1/agents/a1'
    nav.params = { projectId: 'p1' }
  }

  it('janela 640 com título, indicador 1·2·3 e a nota do celular', async () => {
    renderDialog()
    const dialog = await screen.findByRole('dialog', { name: 'Abrir projeto' })
    expect(dialog.className).toContain('sm:max-w-[640px]')
    const steps = within(
      screen.getByRole('list', { name: 'Passos' }),
    ).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      '1Pasta',
      '2Detecção',
      '3Permissões',
    ])
    expect(steps[0]?.getAttribute('aria-current')).toBe('step')
    expect(steps[2]?.getAttribute('data-state')).toBe('next')
    expect(
      screen.getByText(
        'Os projetos são pastas no seu computador. Para abrir um novo, use o Capricorn no Mac ou no PC.',
      ).className,
    ).toContain('md:hidden')
    expect(screen.getByText('Onde está o projeto?')).toBeTruthy()
    expect(
      screen.getByText('Cole o caminho ou clique em Escolher…'),
    ).toBeTruthy()
    // passo 1 sem Voltar
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
  })

  it('Recentes: caminhos dos projetos da empresa sem repetir; clicar preenche', async () => {
    list.mockResolvedValue([
      ...threeProjects(),
      projectItem({ id: 'p4', path: '~/code/web-app' }),
      projectItem({ id: 'p5', path: null }),
    ])
    renderDialog()
    const recent = await screen.findByRole('button', { name: '~/code/web-app' })
    expect(
      screen
        .getAllByRole('button', { name: /^~\/code\// })
        .map((b) => b.textContent),
    ).toEqual(['~/code/web-app', '~/code/docs', '~/code/mobile'])
    expect(recent.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(recent)
    expect(pathField().value).toBe('~/code/web-app')
    expect(recent.getAttribute('aria-pressed')).toBe('true')
  })

  it('Continuar só com caminho', async () => {
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(pathField(), { target: { value: '   ' } })
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('runner desligado: aviso com o comando, Escolher… e Continuar desligados', async () => {
    myRunner.mockResolvedValue(null)
    renderDialog()
    expect(
      await screen.findByText(
        'Ligue o runner neste computador para abrir uma pasta.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('npm run dev -w @capricorn/runner')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Escolher…' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.change(pathField(), { target: { value: '~/x' } })
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('Escolher… com 409 runner_offline mostra o aviso do runner', async () => {
    request.mockRejectedValue(
      conflict({ code: 'runner_offline', message: 'x' }),
    )
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    expect(
      await screen.findByText(
        'Ligue o runner neste computador para abrir uma pasta.',
      ),
    ).toBeTruthy()
  })

  it('cancelar o seletor do sistema volta ao passo 1 sem erro', async () => {
    runnerAnswers({ 'pick-1': view({ result: { path: null } }) })
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    const choose = screen.getByRole('button', { name: 'Escolher…' })
    fireEvent.click(choose)
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('c1', { kind: 'pick' }),
    )
    await waitFor(() => expect(choose.getAttribute('aria-busy')).toBe('false'))
    expect(screen.getByText('Onde está o projeto?')).toBeTruthy()
    expect(pathField().value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(
      screen.getByText('Cole o caminho ou clique em Escolher…'),
    ).toBeTruthy()
    expect(
      within(screen.getByRole('list', { name: 'Passos' }))
        .getAllByRole('listitem')[0]
        ?.getAttribute('aria-current'),
    ).toBe('step')
  })

  it('carregando enquanto o seletor está aberto; clicar de novo não pede outro', async () => {
    runnerAnswers({})
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    const choose = await screen.findByRole('button', { busy: true })
    expect(choose.querySelector('[data-slot="spinner"]')).not.toBeNull()
    fireEvent.click(choose)
    expect(request).toHaveBeenCalledTimes(1)
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('pedido expired: avisa que o runner desligou e deixa tentar de novo', async () => {
    runnerAnswers({
      'pick-1': view({ status: 'expired' }),
      'pick-2': view({ result: { path: '/Users/ana/code/payments' } }),
      'inspect-3': view({ kind: 'inspect', result: inspection() }),
    })
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    expect(
      await screen.findByText('O runner desligou antes de responder.'),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    // escolheu: vai ao passo 2 e lê a pasta
    expect(await screen.findByText('Repositório git')).toBeTruthy()
    expect(request).toHaveBeenLastCalledWith('c1', {
      kind: 'inspect',
      path: '/Users/ana/code/payments',
    })
  })

  it('POST do pick com outro erro: mensagem de falha', async () => {
    request.mockRejectedValue(conflict({ code: 'forbidden', message: 'x' }))
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    expect(
      await screen.findByText('Não deu para abrir o seletor de pastas.'),
    ).toBeTruthy()
  })

  it('sem seletor de pastas (picker_unavailable): pede para colar o caminho, sem tentar de novo', async () => {
    runnerAnswers({
      'pick-1': view({
        status: 'failed',
        error: {
          code: 'picker_unavailable',
          message: 'Este computador não tem seletor de pastas. Cole o caminho.',
        },
      }),
    })
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    const note = await screen.findByText(
      'Este computador não tem seletor de pastas. Cole o caminho.',
    )
    expect(note.closest('[role="note"]')).not.toBeNull()
    expect(
      screen.queryByText('Não deu para abrir o seletor de pastas.'),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull()
  })

  it('seletor falhou: mensagem de falha', async () => {
    runnerAnswers({
      'pick-1': view({ status: 'failed', error: { code: 'x', message: 'x' } }),
    })
    renderDialog()
    await waitFor(() => expect(myRunner).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Escolher…' }))
    expect(
      await screen.findByText('Não deu para abrir o seletor de pastas.'),
    ).toBeTruthy()
  })

  it('passo 2: lista na ordem, contagem e Continuar', async () => {
    await toDetection()
    expect(await screen.findByText('Repositório git')).toBeTruthy()
    expect(screen.getByText('payments')).toBeTruthy()
    expect(screen.getByText('/Users/ana/code/payments')).toBeTruthy()
    const rows = document.querySelectorAll('[data-slot="detection-row"]')
    expect([...rows].map((row) => row.textContent)).toEqual([
      'Repositório gitmain · github.com/capricorn/payments · limpo',
      'NestJS · TypeScript · Postgres',
      'Comandosstart:dev · test · lint',
      'Regras dos agentesCLAUDE.md',
      'Sem fichas de funcionalidadeFicam em docs/funcionalidades',
      '.env com chavesOs agentes não vão ler nem copiar este arquivo',
    ])
    expect(screen.getByText('6 de 6 itens lidos')).toBeTruthy()
    expect((continueButton() as HTMLButtonElement).disabled).toBe(false)
    expect(
      within(screen.getByRole('list', { name: 'Passos' }))
        .getAllByRole('listitem')[0]
        ?.getAttribute('data-state'),
    ).toBe('done')
  })

  it('passo 2 lendo: "Lendo a pasta…", sem contagem e Continuar desligado', async () => {
    runnerAnswers({})
    renderDialog()
    await typePath('~/code/novo')
    fireEvent.click(continueButton())
    expect(await screen.findByText('Lendo a pasta…')).toBeTruthy()
    // nome provisório: a última parte do caminho
    expect(screen.getByText('novo')).toBeTruthy()
    expect(screen.queryByText(/itens lidos/)).toBeNull()
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('a raiz do disco tem o próprio caminho como nome provisório', async () => {
    runnerAnswers({})
    renderDialog()
    await typePath('/')
    fireEvent.click(continueButton())
    await screen.findByText('Lendo a pasta…')
    expect(screen.getAllByText('/')).toHaveLength(2)
  })

  it('existingProjectId: "{nome} já está aberto" com o link e Continuar desligado', async () => {
    const { onOpenChange } = { onOpenChange: vi.fn() }
    runnerAnswers({
      'inspect-1': view({
        kind: 'inspect',
        result: inspection({ existingProjectId: 'p2' }),
      }),
    })
    renderDialog(onOpenChange)
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    expect(await screen.findByText('docs-site já está aberto.')).toBeTruthy()
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o projeto?' }))
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({
      c1: 'p2',
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('existingProjectId fora da lista usa o nome da pasta', async () => {
    await toDetection(inspection({ existingProjectId: 'p-x' }))
    expect(await screen.findByText('payments já está aberto.')).toBeTruthy()
  })

  it('readable: false mostra o texto de privacidade e Continuar desligado', async () => {
    await toDetection(
      inspection({
        readable: false,
        git: null,
        stack: [],
        commands: [],
        rules: [],
        secrets: [],
      }),
    )
    expect(
      await screen.findByText(
        'O Capricorn não tem acesso a esta pasta. Libere em Ajustes do sistema › Privacidade.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Não deu para ler')).toBeTruthy()
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText(/itens lidos/)).toBeNull()
  })

  it('pasta não encontrada', async () => {
    runnerAnswers({
      'inspect-1': view({
        kind: 'inspect',
        status: 'failed',
        error: { code: 'folder_not_found', message: 'x' },
      }),
    })
    renderDialog()
    await typePath('~/sumiu')
    fireEvent.click(continueButton())
    expect(await screen.findByText('Pasta não encontrada')).toBeTruthy()
    expect((continueButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('leitura failed ou expired: tentar de novo lê outra vez', async () => {
    runnerAnswers({
      'inspect-1': view({ kind: 'inspect', status: 'failed' }),
      'inspect-2': view({ kind: 'inspect', status: 'expired' }),
      'inspect-3': view({ kind: 'inspect', result: inspection() }),
    })
    renderDialog()
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    expect(await screen.findByText('Não deu para ler a pasta.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByText('O runner desligou antes de responder.'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Repositório git')).toBeTruthy()
  })

  it.each([
    ['runner_offline', 'Ligue o runner neste computador para abrir uma pasta.'],
    ['forbidden', 'Não deu para ler a pasta.'],
  ])('POST do inspect com %s', async (code, text) => {
    request.mockRejectedValue(conflict({ code, message: 'x' }))
    renderDialog()
    await typePath('~/x')
    fireEvent.click(continueButton())
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('Trocar pasta e Voltar levam ao passo 1 com o caminho', async () => {
    const read = view({ kind: 'inspect', result: inspection() })
    runnerAnswers({ 'inspect-1': read, 'inspect-2': read })
    renderDialog()
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar pasta' }))
    expect(pathField().value).toBe('/Users/ana/code/payments')

    fireEvent.click(continueButton())
    await screen.findByText('Repositório git')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.getByText('Onde está o projeto?')).toBeTruthy()
  })

  it('passo 3: matriz padrão; Operador × Rodar vai de "!" para "—"; Voltar volta ao 2', async () => {
    await toDetection()
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    expect(screen.getByText('Quem pode o quê')).toBeTruthy()
    const cell = screen.getByRole('button', {
      name: 'Operador · Rodar: pede sua vez',
    })
    expect(cell.textContent).toContain('!')
    fireEvent.click(cell)
    const changed = screen.getByRole('button', {
      name: 'Operador · Rodar: não pode',
    })
    expect(changed.textContent).toContain('—')
    fireEvent.click(changed)
    expect(
      screen.getByRole('button', { name: 'Operador · Rodar: pode' })
        .textContent,
    ).toContain('✓')
    expect(screen.getByText('pede sua vez')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.getByText('Repositório git')).toBeTruthy()
  })

  it('"Abrir projeto" manda a matriz alterada, desliga enquanto vai e fecha no fim', async () => {
    let finish: (
      value: Awaited<ReturnType<typeof createProject>>,
    ) => void = () => {}
    create.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const onOpenChange = vi.fn()
    runnerAnswers({
      'inspect-1': view({ kind: 'inspect', result: inspection() }),
      'link-x': view({ kind: 'link', result: {} }),
    })
    renderDialog(onOpenChange)
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(
      screen.getByRole('button', { name: 'Operador · Rodar: pede sua vez' }),
    )
    const open = screen.getByRole('button', { name: 'Abrir projeto' })
    fireEvent.click(open)

    await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(true))
    expect(open.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(open)
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith('c1', {
      name: 'payments',
      path: '/Users/ana/code/payments',
      permissions: {
        ...DEFAULT_PROJECT_PERMISSIONS,
        OPERATOR: {
          ...DEFAULT_PROJECT_PERMISSIONS.OPERATOR,
          RUN_COMMAND: 'deny',
        },
      },
    })

    finish({ id: 'p9', name: 'payments', linkRequestId: 'link-x' })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith('payments aberto.')
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p9')
  })

  it('409 project_exists no POST oferece "Ir para o projeto"', async () => {
    create.mockRejectedValue(
      conflict({ code: 'project_exists', message: 'x', projectId: 'p3' }),
    )
    const onOpenChange = vi.fn()
    runnerAnswers({
      'inspect-1': view({ kind: 'inspect', result: inspection() }),
    })
    renderDialog(onOpenChange)
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
    expect(await screen.findByText('mobile-app já está aberto.')).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: 'Abrir projeto',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o projeto?' }))
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p3')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it.each([
    ['Voltar', 'Voltar'],
    ['Trocar pasta', 'Trocar pasta'],
  ])(
    'depois do 409, %s e outra pasta: passo 3 sem aviso velho e Abrir projeto ligado',
    async (_, how) => {
      create
        .mockRejectedValueOnce(
          conflict({ code: 'project_exists', message: 'x', projectId: 'p3' }),
        )
        .mockReturnValue(new Promise(() => {}))
      runnerAnswers({
        'inspect-1': view({ kind: 'inspect', result: inspection() }),
        'inspect-2': view({
          kind: 'inspect',
          result: inspection({ path: '/Users/ana/code/outro', name: 'outro' }),
        }),
      })
      renderDialog()
      await typePath('/Users/ana/code/payments')
      fireEvent.click(continueButton())
      await waitFor(() =>
        expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
      )
      fireEvent.click(continueButton())
      fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
      await screen.findByText('mobile-app já está aberto.')

      // volta ao passo 2, depois ao 1 (Voltar duas vezes, ou Voltar + Trocar pasta)
      fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
      fireEvent.click(screen.getByRole('button', { name: how }))
      fireEvent.change(pathField(), {
        target: { value: '/Users/ana/code/outro' },
      })
      fireEvent.click(continueButton())
      await waitFor(() =>
        expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
      )
      fireEvent.click(continueButton())

      expect(screen.queryByText(/já está aberto/)).toBeNull()
      expect(
        screen.queryByRole('button', { name: 'Ir para o projeto?' }),
      ).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      const open = screen.getByRole('button', { name: 'Abrir projeto' })
      expect((open as HTMLButtonElement).disabled).toBe(false)
      fireEvent.click(open)
      await waitFor(() =>
        expect(create).toHaveBeenLastCalledWith('c1', {
          name: 'outro',
          path: '/Users/ana/code/outro',
          permissions: DEFAULT_PROJECT_PERMISSIONS,
        }),
      )
    },
  )

  it('Voltar do passo 3 ao 2 também apaga o erro do POST', async () => {
    create.mockRejectedValue(conflict({ code: 'runner_offline', message: 'x' }))
    await toDetection()
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    fireEvent.click(continueButton())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('409 project_exists de projeto fora da lista usa o nome da pasta', async () => {
    create.mockRejectedValue(
      conflict({ code: 'project_exists', message: 'x', projectId: 'p-x' }),
    )
    await toDetection()
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
    expect(await screen.findByText('payments já está aberto.')).toBeTruthy()
  })

  it('outro erro no POST aparece como alerta', async () => {
    create.mockRejectedValue(conflict({ code: 'runner_offline', message: 'x' }))
    await toDetection()
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ligue o runner neste computador para abrir uma pasta.',
    )
  })

  it('numa tela de projeto, "Ir para o projeto?" abre a mesma tela nele', async () => {
    onProjectPage()
    const onOpenChange = vi.fn()
    runnerAnswers({
      'inspect-1': view({
        kind: 'inspect',
        result: inspection({ existingProjectId: 'p2' }),
      }),
    })
    renderDialog(onOpenChange)
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ir para o projeto?' }),
    )
    expect(nav.push).toHaveBeenCalledWith('/projects/p2/agents/a1')
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p2')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('numa tela de projeto, abrir leva à mesma tela no projeto novo', async () => {
    onProjectPage()
    create.mockResolvedValue({
      id: 'p9',
      name: 'payments',
      linkRequestId: 'link-x',
    })
    const onOpenChange = vi.fn()
    runnerAnswers({
      'inspect-1': view({ kind: 'inspect', result: inspection() }),
      'link-x': view({ kind: 'link', result: {} }),
    })
    renderDialog(onOpenChange)
    await typePath('/Users/ana/code/payments')
    fireEvent.click(continueButton())
    await waitFor(() =>
      expect((continueButton() as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(continueButton())
    fireEvent.click(screen.getByRole('button', { name: 'Abrir projeto' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(nav.push).toHaveBeenCalledWith('/projects/p9/agents/a1')
    expect(useProjectStore.getState().lastProjectIdByCompany.c1).toBe('p9')
  })

  it('o X fecha a janela', async () => {
    const { onOpenChange } = renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: 'Fechar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
