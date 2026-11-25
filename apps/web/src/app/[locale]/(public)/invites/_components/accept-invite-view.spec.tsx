import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { Me } from '@/lib/api/types'
import { acceptInviteWithNewAccount } from '@/services/invites.service'
import { getCurrentUser } from '@/services/session.service'
import { useUiStore } from '@/stores/ui-store'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { AcceptInviteView } from './accept-invite-view'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/services/invites.service', async (original) => ({
  ...(await original<typeof import('@/services/invites.service')>()),
  acceptInviteWithNewAccount: vi.fn(),
}))
vi.mock('@/lib/api/client', () => ({
  api: { post: vi.fn() },
}))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
  useRouter: () => router,
}))
const get = vi.mocked(getCurrentUser)
const post = vi.mocked(acceptInviteWithNewAccount)
const previewGet = vi.mocked(api.post)
/** `api.post` fora da prévia: aceitar com sessão e sair. */
const accept = vi.fn()

const preview = {
  companyName: 'Capricorn Labs',
  inviterName: 'Claudio Soares',
  role: 'member',
  email: 'bia@capricornlabs.dev',
}

const me: Me = {
  user: {
    id: 'u-1',
    name: 'Ana',
    email: 'ana@capricornlabs.dev',
    emailVerified: true,
  },
  companies: [],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

function loggedIn() {
  get.mockResolvedValue(me)
}
function loggedOut() {
  get.mockResolvedValue(null)
}
function renderView(searchParams = '?token=convite-1') {
  return renderWithProviders(<AcceptInviteView />, { searchParams })
}

describe('AcceptInviteView', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    previewGet.mockReset()
    accept.mockReset()
    previewGet.mockImplementation((...args: unknown[]) =>
      args[0] === '/invites/preview'
        ? Promise.resolve({ data: preview })
        : (accept(...args) as Promise<never>),
    )
    router.push.mockReset()
    router.replace.mockReset()
    useUiStore.setState({ pendingInviteToken: null })
  })

  it('sem token → "Convite expirado"', async () => {
    loggedOut()
    renderView('')
    expect(
      await screen.findByRole('heading', { name: 'Convite expirado' }),
    ).toBeDefined()
    expect(post).not.toHaveBeenCalled()
    expect(previewGet).not.toHaveBeenCalled()
  })

  it('pede a prévia do convite à API com o token', async () => {
    loggedOut()
    renderView()
    await screen.findByRole('heading', { name: 'Entrar na Capricorn Labs' })
    expect(previewGet).toHaveBeenCalledWith('/invites/preview', {
      token: 'convite-1',
    })
  })

  it.each([
    ['401 invalid_token', apiError(401, 'invalid_token')],
    ['422 invalid_request', apiError(422, 'invalid_request')],
  ])(
    'prévia com %s → "Convite expirado" e esquece o convite guardado',
    async (_, error) => {
      loggedIn()
      previewGet.mockReset()
      previewGet.mockRejectedValueOnce(error)
      useUiStore.setState({ pendingInviteToken: 'convite-1' })
      renderView('')

      expect(
        await screen.findByRole('heading', { name: 'Convite expirado' }),
      ).toBeDefined()
      expect(
        screen.queryByRole('button', { name: 'Aceitar convite' }),
      ).toBeNull()
      await waitFor(() =>
        expect(useUiStore.getState().pendingInviteToken).toBeNull(),
      )
    },
  )

  it('prévia indisponível (rede) → telas sem os dados do convite', async () => {
    loggedOut()
    previewGet.mockReset()
    previewGet.mockRejectedValueOnce(new Error('rede'))
    renderView()
    expect(
      await screen.findByRole('heading', { name: 'Criar conta e entrar' }),
    ).toBeDefined()
  })

  describe('sem sessão', () => {
    beforeEach(loggedOut)

    function fill() {
      fireEvent.change(screen.getByLabelText('Seu nome'), {
        target: { value: ' Carla Dias ' },
      })
      fireEvent.change(screen.getByLabelText('Senha'), {
        target: { value: 'senha-forte-12' },
      })
      fireEvent.click(
        screen.getByRole('button', { name: 'Aceitar e criar conta' }),
      )
    }

    it('cria a conta, aceita e vai para o início', async () => {
      post.mockResolvedValueOnce({
        membershipId: 'm-2',
        tokens: { accessToken: 'at-1', sessionId: 'sid-1', expiresIn: 900 },
      })
      renderView()
      expect(
        await screen.findByRole('heading', {
          name: 'Entrar na Capricorn Labs',
        }),
      ).toBeDefined()
      expect(
        screen.getByText('Claudio Soares convidou você como Membro.'),
      ).toBeDefined()
      expect(screen.getByText('Convite · Capricorn Labs')).toBeDefined()
      const email = screen.getByLabelText('E-mail') as HTMLInputElement
      expect(email.value).toBe('bia@capricornlabs.dev')
      expect(email.readOnly).toBe(true)
      expect(
        screen.getByRole('heading', { name: 'Entrar na Capricorn Labs' }),
      ).toBeDefined()
      fill()

      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
      expect(post).toHaveBeenCalledWith({
        token: 'convite-1',
        name: 'Carla Dias',
        password: 'senha-forte-12',
        deviceName: expect.any(String),
      })
    })

    it('valida sem chamar a API', async () => {
      renderView()
      await screen.findByLabelText('Seu nome')
      fireEvent.click(
        screen.getByRole('button', { name: 'Aceitar e criar conta' }),
      )
      expect(await screen.findByText('Informe seu nome.')).toBeDefined()
      expect(post).not.toHaveBeenCalled()
    })

    it('forbidden (já existe conta) → "Entrar para aceitar" guarda o token (fora da URL) e vai ao login', async () => {
      post.mockRejectedValueOnce(apiError(403, 'forbidden'))
      renderView()
      await screen.findByLabelText('Seu nome')
      fill()

      expect(
        await screen.findByRole('heading', { name: 'Você já tem conta' }),
      ).toBeDefined()
      fireEvent.click(
        screen.getByRole('button', { name: 'Entrar para aceitar' }),
      )
      expect(useUiStore.getState().pendingInviteToken).toBe('convite-1')
      expect(router.push).toHaveBeenCalledWith('/sign-in?next=%2Finvites')
    })

    it('"Já tem conta com este e-mail? Entrar" faz o mesmo', async () => {
      renderView()
      fireEvent.click(await screen.findByRole('button', { name: 'Entrar' }))
      expect(useUiStore.getState().pendingInviteToken).toBe('convite-1')
      expect(router.push).toHaveBeenCalledWith('/sign-in?next=%2Finvites')
    })

    it('invalid_token → "Convite expirado"', async () => {
      post.mockRejectedValueOnce(apiError(401, 'invalid_token'))
      renderView()
      await screen.findByLabelText('Seu nome')
      fill()
      expect(
        await screen.findByRole('heading', { name: 'Convite expirado' }),
      ).toBeDefined()
    })

    it('token com formato inválido (422 no campo token) → "Convite expirado"', async () => {
      post.mockRejectedValueOnce(
        apiError(
          422,
          'invalid_request',
          {},
          { issues: [{ path: 'token', message: 'x' }] },
        ),
      )
      renderView()
      await screen.findByLabelText('Seu nome')
      fill()
      expect(
        await screen.findByRole('heading', { name: 'Convite expirado' }),
      ).toBeDefined()
    })

    it('422 invalid_request em outro campo → aviso geral, continua no formulário', async () => {
      post.mockRejectedValueOnce(
        apiError(
          422,
          'invalid_request',
          {},
          {
            issues: [{ path: 'name', message: 'x' }],
          },
        ),
      )
      renderView()
      await screen.findByLabelText('Seu nome')
      fill()
      expect(
        await screen.findByText('Confira os campos e tente de novo.'),
      ).toBeDefined()
      expect(screen.getByLabelText('Seu nome')).toBeDefined()
    })

    it('conta nova: depois de aceitar não pisca "Convite expirado"', async () => {
      post.mockResolvedValueOnce({
        membershipId: 'm-2',
        tokens: { accessToken: 'at-1', sessionId: 'sid-1', expiresIn: 900 },
      })
      useUiStore.setState({ pendingInviteToken: 'convite-guardado' })
      renderView('')
      await screen.findByLabelText('Seu nome')
      fill()
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
      expect(useUiStore.getState().pendingInviteToken).toBeNull()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(
        screen.queryByRole('heading', { name: 'Convite expirado' }),
      ).toBeNull()
    })

    it('weak_password → erro no campo de senha', async () => {
      post.mockRejectedValueOnce(apiError(422, 'weak_password'))
      renderView()
      await screen.findByLabelText('Seu nome')
      fill()
      expect(
        await screen.findByText('Use pelo menos 12 caracteres.'),
      ).toBeDefined()
    })
  })

  describe('com sessão', () => {
    beforeEach(loggedIn)

    it('mostra a conta, aceita com o token e vai para o início', async () => {
      accept.mockResolvedValueOnce({ data: { membershipId: 'm-1' } })
      useUiStore.setState({ pendingInviteToken: 'convite-1' })
      renderView()

      expect(
        await screen.findByText(
          'Claudio Soares convidou você como Membro. Você entra com a conta ana@capricornlabs.dev.',
        ),
      ).toBeDefined()
      expect(
        screen.getByRole('heading', { name: 'Convite para a Capricorn Labs' }),
      ).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Aceitar convite' }))

      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
      expect(accept).toHaveBeenCalledWith('/invites/accept', {
        token: 'convite-1',
      })
      expect(useUiStore.getState().pendingInviteToken).toBeNull()
      expect(
        screen.getByRole('link', { name: 'Agora não' }).getAttribute('href'),
      ).toBe('/')
    })

    it('depois de aceitar não pisca "Convite expirado" (o store é limpo, a tela guarda o token)', async () => {
      accept.mockResolvedValueOnce({ data: { membershipId: 'm-1' } })
      useUiStore.setState({ pendingInviteToken: 'convite-guardado' })
      renderView('')
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'))
      expect(useUiStore.getState().pendingInviteToken).toBeNull()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(
        screen.queryByRole('heading', { name: 'Convite expirado' }),
      ).toBeNull()
    })

    it.each([
      [401, 'invalid_token'],
      [409, 'already_member'],
    ])('%i %s esquece o convite guardado', async (status, code) => {
      accept.mockRejectedValueOnce(apiError(status, code))
      useUiStore.setState({ pendingInviteToken: 'convite-guardado' })
      renderView('')
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      await waitFor(() =>
        expect(useUiStore.getState().pendingInviteToken).toBeNull(),
      )
    })

    it('"Agora não" esquece o convite guardado', async () => {
      useUiStore.setState({ pendingInviteToken: 'convite-guardado' })
      renderView('')
      fireEvent.click(await screen.findByRole('link', { name: 'Agora não' }))
      expect(useUiStore.getState().pendingInviteToken).toBeNull()
    })

    it('usa o token guardado antes do login (sem token na URL)', async () => {
      accept.mockResolvedValueOnce({ data: { membershipId: 'm-1' } })
      useUiStore.setState({ pendingInviteToken: 'convite-guardado' })
      renderView('')
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      await waitFor(() =>
        expect(accept).toHaveBeenCalledWith('/invites/accept', {
          token: 'convite-guardado',
        }),
      )
    })

    it('invite_email_mismatch → "Trocar de conta" sai, guarda o token e vai ao login', async () => {
      accept
        .mockRejectedValueOnce(apiError(422, 'invite_email_mismatch'))
        .mockResolvedValueOnce({ status: 204, data: '' })
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )

      expect(
        await screen.findByRole('heading', {
          name: 'Este convite é para outro e-mail',
        }),
      ).toBeDefined()
      expect(
        screen.getByText(
          'O convite foi para bia@capricornlabs.dev, mas você entrou como ana@capricornlabs.dev. Saia e entre com o e-mail do convite.',
        ),
      ).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Trocar de conta' }))

      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith('/sign-in?next=%2Finvites'),
      )
      expect(accept).toHaveBeenLastCalledWith('/auth/logout')
      expect(useUiStore.getState().pendingInviteToken).toBe('convite-1')
    })

    it('already_member → "Você já está na {empresa}" com link para o início', async () => {
      accept.mockRejectedValueOnce(apiError(409, 'already_member'))
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      expect(
        await screen.findByRole('heading', {
          name: 'Você já está na Capricorn Labs',
        }),
      ).toBeDefined()
      expect(
        screen
          .getByRole('link', { name: 'Abrir a Capricorn Labs' })
          .getAttribute('href'),
      ).toBe('/')
    })

    it('invalid_token → "Convite expirado"', async () => {
      accept.mockRejectedValueOnce(apiError(401, 'invalid_token'))
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      expect(
        await screen.findByRole('heading', { name: 'Convite expirado' }),
      ).toBeDefined()
    })

    it('outro erro → aviso, continua na tela', async () => {
      accept.mockRejectedValueOnce(new Error('rede'))
      renderView()
      fireEvent.click(
        await screen.findByRole('button', { name: 'Aceitar convite' }),
      )
      expect(
        await screen.findByText('Algo deu errado. Tente de novo.'),
      ).toBeDefined()
    })
  })
})
