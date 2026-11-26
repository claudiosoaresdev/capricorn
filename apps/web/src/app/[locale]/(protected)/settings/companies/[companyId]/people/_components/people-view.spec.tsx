import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { getCurrentUser } from '@/services/session.service'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { PeopleView } from './people-view'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
// o ConfirmDialog de verdade, guardando o título de cada render (inclusive o
// do fechamento, quando a animação ainda mostra o texto)
const confirmRenders = vi.hoisted(
  () => [] as { open: boolean; title: string }[],
)
vi.mock('@/components/confirm-dialog', async (original) => {
  const actual = await original<typeof import('@/components/confirm-dialog')>()
  return {
    ConfirmDialog: (props: Parameters<typeof actual.ConfirmDialog>[0]) => {
      confirmRenders.push({ open: props.open, title: props.title })
      return <actual.ConfirmDialog {...props} />
    },
  }
})

const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const patch = vi.mocked(api.patch)
const del = vi.mocked(api.delete)
const getSession = vi.mocked(getCurrentUser)

type Role = 'owner' | 'admin' | 'member'

const people: [string, string, string, Role, string[]][] = [
  ['m1', 'Claudio Soares', 'claudio@x.dev', 'owner', []],
  ['m2', 'Ana Lima', 'ana@x.dev', 'admin', []],
  ['m3', 'Bruno Reis', 'bruno@x.dev', 'member', ['p1', 'p2']],
  ['m4', 'Carla Dias', 'carla@x.dev', 'member', ['p1']],
]
const membersAs = (youId: string) =>
  people.map(([membershipId, name, email, role, projectIds]) => ({
    membershipId,
    name,
    email,
    role,
    projectIds,
    isYou: membershipId === youId,
  }))
const invites = [
  {
    inviteId: 'i1',
    email: 'diego@x.dev',
    role: 'member',
    projectIds: [],
    expiresAt: new Date(Date.now() + 6 * 86_400_000 + 60_000).toISOString(),
  },
]

function renderView({
  role = 'owner',
  youId = 'm1',
  emailVerified = true,
  searchParams = '',
}: {
  role?: Role
  youId?: string
  emailVerified?: boolean
  searchParams?: string
} = {}) {
  getSession.mockResolvedValue({
    user: { id: 'u1', name: 'Eu', email: 'eu@x.dev', emailVerified },
    companies: [
      {
        companyId: 'c1',
        name: 'Capricorn Labs',
        role,
        projectIds: role === 'member' ? ['p1'] : [],
      },
    ],
    twoFactor: { enabled: false, recoveryCodesLeft: 0 },
  })
  get.mockImplementation((url: string) =>
    Promise.resolve({
      data: url.endsWith('/invites')
        ? { invites }
        : { members: membersAs(youId) },
    }),
  )
  const onUrlUpdate = vi.fn()
  renderWithProviders(<PeopleView companyId="c1" />, {
    searchParams,
    onUrlUpdate,
  })
  return { onUrlUpdate }
}

const rowOf = (name: string) => {
  const row = screen.getByText(name).closest('tr')
  if (!row) throw new Error(`sem linha para ${name}`)
  return within(row)
}
const names = () =>
  screen.getAllByTestId('member-name').map((node) => node.textContent)

describe('PeopleView', () => {
  beforeEach(() => {
    for (const fn of [get, post, patch, del, getSession]) fn.mockReset()
    toast.success.mockReset()
    toast.error.mockReset()
  })

  it('Dono: lista com "você", projetos, papéis editáveis e convites', async () => {
    renderView()
    await screen.findByText('Carla Dias')
    expect(get).toHaveBeenCalledWith('/companies/c1/memberships')

    const claudio = rowOf('Claudio Soares')
    expect(claudio.getByText('você')).toBeDefined()
    expect(claudio.getByText(/todos os projetos/)).toBeDefined()
    expect(claudio.queryByRole('button', { name: /Remover/ })).toBeNull()
    expect(rowOf('Bruno Reis').getByText(/2 projetos/)).toBeDefined()

    const role = rowOf('Ana Lima').getByRole('combobox', {
      name: 'Papel de Ana Lima',
    })
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Dono', 'Admin', 'Membro'])
    expect(
      rowOf('Ana Lima').getByRole('button', { name: 'Remover Ana Lima' }),
    ).toBeDefined()

    const invite = screen.getByRole('button', { name: 'Convidar pessoa' })
    expect((invite as HTMLButtonElement).disabled).toBe(false)
    expect(await screen.findByText('diego@x.dev')).toBeDefined()
    expect(screen.getByText('Convites pendentes · 1')).toBeDefined()
    expect(screen.getByText(/Membro · expira em 6 dias/)).toBeDefined()
  })

  it('Admin: o Dono fica travado e ninguém vira Dono', async () => {
    renderView({ role: 'admin', youId: 'm2' })
    await screen.findByText('Carla Dias')

    const owner = rowOf('Claudio Soares')
    expect(owner.queryByRole('combobox')).toBeNull()
    expect(owner.getByText('Dono')).toBeDefined()
    // o cadeado é focável (botão): o motivo também aparece pelo teclado
    expect(
      owner.getByRole('button', {
        name: 'Só o Dono muda o papel de outro Dono.',
      }),
    ).toBeDefined()
    expect(owner.queryByRole('button', { name: /Remover/ })).toBeNull()

    const role = rowOf('Bruno Reis').getByRole('combobox', {
      name: 'Papel de Bruno Reis',
    })
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Admin', 'Membro'])
    expect(
      rowOf('Bruno Reis').getByRole('button', { name: 'Remover Bruno Reis' }),
    ).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Convidar pessoa' }),
    ).toBeDefined()
  })

  it('Membro: só leitura, sem convites nem ações', async () => {
    renderView({ role: 'member', youId: 'm4' })
    await screen.findByText('Carla Dias')

    expect(
      screen.getByText(
        'Você é Membro. Só Dono e Admin mudam papéis e convidam pessoas.',
      ),
    ).toBeDefined()
    expect(screen.queryByRole('combobox', { name: /Papel de/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remover/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Convidar pessoa' })).toBeNull()
    expect(screen.queryByText(/Convites pendentes/)).toBeNull()
    expect(get).not.toHaveBeenCalledWith('/companies/c1/invites')
  })

  it('trocar papel: PATCH e toast "{nome} agora é {papel}."', async () => {
    patch.mockResolvedValueOnce({ status: 204 })
    renderView()
    await screen.findByText('Bruno Reis')

    fireEvent.change(
      rowOf('Bruno Reis').getByRole('combobox', {
        name: 'Papel de Bruno Reis',
      }),
      { target: { value: 'admin' } },
    )

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/companies/c1/memberships/m3', {
        role: 'admin',
      }),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Bruno Reis agora é Admin.'),
    )
  })

  it('409 last_owner: "A empresa precisa de um Dono"', async () => {
    patch.mockRejectedValueOnce(apiError(409, 'last_owner'))
    renderView()
    await screen.findByText('Claudio Soares')

    fireEvent.change(
      rowOf('Claudio Soares').getByRole('combobox', {
        name: 'Papel de Claudio Soares',
      }),
      { target: { value: 'admin' } },
    )

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('A empresa precisa de um Dono', {
        description: 'Promova outra pessoa a Dono antes de mudar o seu papel.',
      }),
    )
  })

  it('403 ao trocar papel de um Dono mostra a regra', async () => {
    patch.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderView()
    await screen.findByText('Claudio Soares')

    fireEvent.change(
      rowOf('Claudio Soares').getByRole('combobox', {
        name: 'Papel de Claudio Soares',
      }),
      { target: { value: 'member' } },
    )

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Só o Dono muda o papel de outro Dono.',
      ),
    )
  })

  it('remover: confirma, DELETE e toast', async () => {
    del.mockResolvedValueOnce({ status: 204 })
    renderView()
    await screen.findByText('Carla Dias')

    fireEvent.click(
      rowOf('Carla Dias').getByRole('button', { name: 'Remover Carla Dias' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Remover Carla Dias da Capricorn Labs?'),
    ).toBeDefined()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover' }))

    await waitFor(() =>
      expect(del).toHaveBeenCalledWith('/companies/c1/memberships/m4'),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Carla Dias saiu da Capricorn Labs.',
      ),
    )
  })

  it('remover: ao fechar, o diálogo mantém o nome (sem "Remover  da …?")', async () => {
    renderView()
    await screen.findByText('Carla Dias')
    fireEvent.click(
      rowOf('Carla Dias').getByRole('button', { name: 'Remover Carla Dias' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    confirmRenders.length = 0
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    const closing = confirmRenders.filter((render) => !render.open)
    expect(closing.length).toBeGreaterThan(0)
    for (const render of closing) {
      expect(render.title).toBe('Remover Carla Dias da Capricorn Labs?')
    }
  })

  it('remover com 409 last_owner mostra o erro no diálogo', async () => {
    del.mockRejectedValueOnce(apiError(409, 'last_owner'))
    renderView()
    await screen.findByText('Ana Lima')

    fireEvent.click(
      rowOf('Ana Lima').getByRole('button', { name: 'Remover Ana Lima' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover' }))

    expect(
      await within(dialog).findByText(
        'A empresa precisa de pelo menos um dono.',
      ),
    ).toBeDefined()
  })

  it('filtro e ordem vêm da URL (nuqs)', async () => {
    renderView({ searchParams: '?papel=member' })
    await screen.findByText('Carla Dias')
    expect(names()).toEqual(['Bruno Reis', 'Carla Dias'])
  })

  it('busca por nome ou e-mail vai para a URL', async () => {
    const { onUrlUpdate } = renderView()
    await screen.findByText('Carla Dias')

    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Buscar por nome ou e-mail' }),
      {
        target: { value: 'carla@' },
      },
    )

    await waitFor(() => expect(names()).toEqual(['Carla Dias']))
    await waitFor(() =>
      expect(onUrlUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ queryString: '?busca=carla@' }),
      ),
    )
  })

  it('ordem por papel: Dono, Admin, Membro; por nome: alfabética', async () => {
    renderView({ searchParams: '?ordem=papel' })
    await screen.findByText('Carla Dias')
    expect(names()).toEqual([
      'Claudio Soares',
      'Ana Lima',
      'Bruno Reis',
      'Carla Dias',
    ])

    fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar por' }), {
      target: { value: 'nome' },
    })
    await waitFor(() =>
      expect(names()).toEqual([
        'Ana Lima',
        'Bruno Reis',
        'Carla Dias',
        'Claudio Soares',
      ]),
    )
  })

  it('e-mail não confirmado: convidar desligado e "Reenviar" o link', async () => {
    post.mockResolvedValueOnce({ status: 202 })
    renderView({ emailVerified: false })
    await screen.findByText('Carla Dias')

    const invite = screen.getByRole('button', { name: 'Convidar pessoa' })
    expect((invite as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Confirme seu e-mail para convidar')).toBeDefined()
    expect(screen.getByText('Mandamos o link para eu@x.dev.')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Reenviar' }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/auth/verify-email/resend'),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Link reenviado para eu@x.dev.',
      ),
    )
  })

  it('e-mail não confirmado: "Reenviar" convite desligado (a API recusaria)', async () => {
    renderView({ emailVerified: false })
    const resend = await screen.findByRole('button', {
      name: 'Reenviar convite para diego@x.dev',
    })
    expect((resend as HTMLButtonElement).disabled).toBe(true)
    expect(
      (
        screen.getByRole('button', {
          name: 'Revogar convite para diego@x.dev',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false)
  })

  it('convite pendente: reenviar cria outro igual; revogar apaga', async () => {
    post.mockResolvedValueOnce({ data: { inviteId: 'i2' } })
    del.mockResolvedValueOnce({ status: 204 })
    renderView()
    await screen.findByText('diego@x.dev')

    fireEvent.click(
      screen.getByRole('button', { name: 'Reenviar convite para diego@x.dev' }),
    )
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/companies/c1/invites', {
        email: 'diego@x.dev',
        role: 'member',
        projectIds: [],
      }),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Convite reenviado para diego@x.dev.',
      ),
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Revogar convite para diego@x.dev' }),
    )
    await waitFor(() =>
      expect(del).toHaveBeenCalledWith('/companies/c1/invites/i1'),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Convite para diego@x.dev revogado.',
      ),
    )
  })

  it('falha ao carregar a sessão: erro com "Tentar de novo", não "não faz parte"', async () => {
    getSession.mockRejectedValueOnce(apiError(502, 'unavailable'))
    renderWithProviders(<PeopleView companyId="c1" />)
    expect(
      await screen.findByText('Não deu para carregar sua conta.'),
    ).toBeDefined()
    expect(screen.queryByText('Você não faz parte desta empresa.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeDefined()
  })

  it('empresa fora do /me: "Você não faz parte desta empresa."', async () => {
    getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Eu', email: 'eu@x.dev', emailVerified: true },
      companies: [],
      twoFactor: { enabled: false, recoveryCodesLeft: 0 },
    })
    renderWithProviders(<PeopleView companyId="c1" />)
    expect(
      await screen.findByText('Você não faz parte desta empresa.'),
    ).toBeDefined()
  })

  it('convites: esqueleto enquanto carregam e erro quando falham', async () => {
    let failInvites: (error: unknown) => void = () => undefined
    renderView()
    get.mockImplementation((url: string) =>
      url.endsWith('/invites')
        ? new Promise((_, reject) => {
            failInvites = reject
          })
        : Promise.resolve({ data: { members: membersAs('m1') } }),
    )
    await screen.findByText('Carla Dias')
    const section = within(
      screen.getByRole('region', { name: 'Convites pendentes · 0' }),
    )
    expect(section.getByText('Carregando convites…')).toBeDefined()

    failInvites(apiError(500, 'unknown'))
    expect(
      await section.findByText('Não deu para carregar os convites.'),
    ).toBeDefined()
  })

  it('"Convidar pessoa" abre a janela', async () => {
    renderView()
    await screen.findByText('Carla Dias')
    fireEvent.click(screen.getByRole('button', { name: 'Convidar pessoa' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('O link vale por 7 dias.')).toBeDefined()
  })
})
