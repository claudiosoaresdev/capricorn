import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import type { CompanyRole } from '@/lib/api/types'
import { listProjects } from '@/services/projects.service'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { useProjectStore } from '@/stores/project-store'
import { sessionAs } from '@/testing/hire-fixtures'
import { projectItem, threeProjects } from '@/testing/project-fixtures'
import { renderWithProviders } from '@/testing/providers'

import { ProjectSwitcher } from './project-switcher'

const nav = vi.hoisted(() => ({
  pathname: '/',
  params: {} as Record<string, string>,
  push: vi.fn(),
}))
vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => nav.params }))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}))
// jsdom não tem matchMedia; o SidebarProvider pergunta se é celular
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
const session = vi.mocked(getCurrentUser)
const list = vi.mocked(listProjects)

const DAY_MS = 24 * 60 * 60_000

function renderSwitcher(
  role: CompanyRole = 'owner',
  props: { onOpenFolder?: () => void; onNavigate?: () => void } = {},
) {
  session.mockResolvedValue(sessionAs(role))
  const onOpenFolder = props.onOpenFolder ?? vi.fn()
  return renderWithProviders(
    <SidebarProvider>
      <ProjectSwitcher onOpenFolder={onOpenFolder} {...props} />
    </SidebarProvider>,
  )
}

const trigger = () =>
  screen.findByRole('button', { name: /^Trocar de projeto: / })

async function openMenu() {
  fireEvent.click(await trigger())
  return screen.findByPlaceholderText('Buscar projeto')
}

describe('ProjectSwitcher', () => {
  beforeAll(() => {
    // o cmdk rola o item ativo para a vista; o jsdom não tem scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
  })

  beforeEach(() => {
    session.mockReset()
    list.mockReset()
    nav.push.mockReset()
    nav.pathname = '/'
    nav.params = {}
    useCompanyStore.setState({ lastCompanyId: null })
    useProjectStore.setState({ lastProjectIdByCompany: {} })
  })

  it('carregando: skeleton de 52 no lugar do seletor', async () => {
    list.mockReturnValue(new Promise(() => {}))
    renderSwitcher()
    const loading = await screen.findByRole('status', {
      name: 'Carregando projetos…',
    })
    expect(loading.className).toContain('h-13')
    expect(loading.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(2)
  })

  it('Dono sem projeto: "Abrir pasta" tracejado abre a janela', async () => {
    list.mockResolvedValue([])
    const onOpenFolder = vi.fn()
    renderSwitcher('owner', { onOpenFolder })
    const open = await screen.findByRole('button', { name: 'Abrir pasta' })
    expect(open.className).toContain('border-dashed')
    expect(open.className).toContain('text-primary-text')
    fireEvent.click(open)
    expect(onOpenFolder).toHaveBeenCalledOnce()
  })

  it('Membro sem projeto: "Nenhum projeto", sem abrir pasta', async () => {
    list.mockResolvedValue([])
    renderSwitcher('member')
    const none = await screen.findByText('Nenhum projeto')
    expect(none.closest('[data-slot="project-switcher-empty"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir pasta' })).toBeNull()
  })

  it('sem empresa não mostra nada', async () => {
    session.mockResolvedValue({ ...sessionAs('owner'), companies: [] })
    const { container } = renderWithProviders(
      <SidebarProvider>
        <ProjectSwitcher onOpenFolder={vi.fn()} />
      </SidebarProvider>,
    )
    await waitFor(() => expect(session).toHaveBeenCalled())
    expect(container.querySelector('[data-slot="project-switcher"]')).toBeNull()
    expect(list).not.toHaveBeenCalled()
  })

  it('fechado: nome do projeto atual e a situação na linha 2', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    const button = await trigger()
    expect(await within(button).findByText('web-app')).toBeDefined()
    expect(within(button).getByText('3 trabalhando').className).toContain(
      'text-live-text',
    )
    expect(button.className).toContain('h-13')
  })

  it('o nome acessível do botão diz o projeto e a situação', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    expect(
      await screen.findByRole('button', {
        name: 'Trocar de projeto: web-app, 3 trabalhando',
      }),
    ).toBeDefined()
  })

  it.each([
    [{ kind: 'your_turn', count: 2 }, '2 sua vez', 'text-primary-text'],
    [{ kind: 'up_to_date' }, 'Em dia', 'text-live-text'],
    [
      {
        kind: 'stopped',
        since: new Date(Date.now() - 3 * DAY_MS).toISOString(),
      },
      'Parado · há 3 dias',
      'text-text-muted',
    ],
    [
      // relógio do navegador atrás do servidor: nunca "em 1 minuto"
      {
        kind: 'stopped',
        since: new Date(Date.now() + 30_000).toISOString(),
      },
      'Parado · há 1 minuto',
      'text-text-muted',
    ],
    [{ kind: 'stopped', since: null }, 'Parado', 'text-text-muted'],
    [{ kind: 'no_computer' }, 'Sem computador', 'text-text-muted'],
  ] as const)('situação %o: "%s"', async (situation, text, tone) => {
    list.mockResolvedValue([projectItem({ situation })])
    renderSwitcher()
    const button = await screen.findByRole('button', {
      name: `Trocar de projeto: web-app, ${text}`,
    })
    const label = await within(button).findByText(text)
    expect(label.className).toContain(tone)
    // ponto nas situações com ponto; "Em dia" leva o ✓; "Sem computador", nada
    const line = label.parentElement!
    expect(line.textContent?.startsWith('●')).toBe(
      !['no_computer', 'up_to_date'].includes(situation.kind),
    )
    expect(line.querySelector('[data-slot="situation-check"]') !== null).toBe(
      situation.kind === 'up_to_date',
    )
  })

  it('no menu, "Em dia" leva o ✓ em live-text no lugar do ponto', async () => {
    list.mockResolvedValue([
      projectItem(),
      projectItem({
        id: 'p2',
        name: 'docs-site',
        situation: { kind: 'up_to_date' },
      }),
    ])
    renderSwitcher()
    await openMenu()
    const docs = screen.getByRole('option', { name: /docs-site/ })
    const check = docs.querySelector('[data-slot="situation-check"]')
    expect(check?.getAttribute('class')).toContain('text-live-text')
    expect(docs.querySelector('.rounded-full')).toBeNull()
    expect(within(docs).getByText('Em dia')).toBeDefined()
  })

  it('menu: busca, projetos com caminho e situação, atual marcado', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    await openMenu()

    const options = screen.getAllByRole('option')
    const [current, docs, mobile] = options
    expect(within(current!).getByText('~/code/web-app')).toBeDefined()
    expect(current!.getAttribute('data-checked')).toBe('true')
    expect(current!.className).toContain('h-11')
    expect(within(docs!).getByText('1 sua vez')).toBeDefined()
    expect(docs!.getAttribute('data-checked')).toBe('false')
    expect(within(mobile!).getByText(/^Parado · há \d+ dias$/)).toBeDefined()
    expect(screen.getByRole('option', { name: /Abrir pasta…/ })).toBeDefined()
  })

  it('escolher outro projeto no menu grava no store e fecha', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: /docs-site/ }))

    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({
      c1: 'p2',
    })
    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Buscar projeto')).toBeNull(),
    )
    expect(within(await trigger()).getByText('docs-site')).toBeDefined()
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('escolher o atual só fecha o menu', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: /web-app/ }))
    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Buscar projeto')).toBeNull(),
    )
    expect(useProjectStore.getState().lastProjectIdByCompany).toEqual({})
  })

  it('numa tela de projeto, escolher outro abre a mesma tela no outro', async () => {
    nav.pathname = '/projects/p1/agents/a1'
    nav.params = { projectId: 'p1' }
    list.mockResolvedValue(threeProjects())
    const onNavigate = vi.fn()
    renderSwitcher('owner', { onNavigate })
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: /mobile-app/ }))
    expect(nav.push).toHaveBeenCalledWith('/projects/p3/agents/a1')
    expect(onNavigate).toHaveBeenCalledOnce()
  })

  it('a busca filtra por nome ou caminho e avisa quando não acha', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher()
    const search = await openMenu()

    fireEvent.change(search, { target: { value: 'mobile' } })
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: /web-app/ })).toBeNull(),
    )
    expect(screen.getByRole('option', { name: /mobile-app/ })).toBeDefined()

    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(await screen.findByText('Nenhum projeto encontrado')).toBeDefined()
    // "Abrir pasta…" fica sempre à mão
    expect(screen.getByRole('option', { name: /Abrir pasta…/ })).toBeDefined()
  })

  it('"Abrir pasta…" fecha o menu e abre a janela', async () => {
    list.mockResolvedValue(threeProjects())
    const onOpenFolder = vi.fn()
    renderSwitcher('admin', { onOpenFolder })
    await openMenu()
    fireEvent.click(screen.getByRole('option', { name: /Abrir pasta…/ }))
    expect(onOpenFolder).toHaveBeenCalledOnce()
    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Buscar projeto')).toBeNull(),
    )
  })

  it('Membro não vê "Abrir pasta…" no menu', async () => {
    list.mockResolvedValue(threeProjects())
    renderSwitcher('member')
    await openMenu()
    expect(screen.getAllByRole('option')).toHaveLength(3)
    expect(screen.queryByRole('option', { name: /Abrir pasta…/ })).toBeNull()
  })

  it('projeto sem pasta (sem computador) não mostra caminho e acha pelo nome', async () => {
    list.mockResolvedValue([
      projectItem({ path: null, situation: { kind: 'no_computer' } }),
    ])
    renderSwitcher()
    const search = await openMenu()
    const option = screen.getByRole('option', { name: /web-app/ })
    expect(option.querySelector('.font-mono')).toBeNull()
    expect(within(option).getByText('Sem computador')).toBeDefined()
    fireEvent.change(search, { target: { value: 'web' } })
    expect(screen.getByRole('option', { name: /web-app/ })).toBeDefined()
  })
})
