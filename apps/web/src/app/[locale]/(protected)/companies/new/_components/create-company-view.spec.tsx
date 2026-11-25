import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { CreateCompanyView } from './create-company-view'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/api/client', () => ({
  api: { post: vi.fn() },
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: unknown }) => (
    <a href={href} {...props}>
      {children as never}
    </a>
  ),
}))
const post = vi.mocked(api.post)
const getSession = vi.mocked(getCurrentUser)

function renderView({
  emailVerified = true,
  companies = [] as { companyId: string; name: string }[],
} = {}) {
  getSession.mockResolvedValue({
    user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified },
    companies: companies.map((c) => ({
      ...c,
      role: 'owner',
      projectIds: [],
    })),
    twoFactor: { enabled: false, recoveryCodesLeft: 0 },
  })
  renderWithProviders(<CreateCompanyView />)
}

describe('CreateCompanyView', () => {
  beforeEach(() => {
    post.mockReset()
    getSession.mockReset()
    useCompanyStore.setState({ lastCompanyId: null })
  })

  it('primeira empresa: passo 2 de 2, Capri e aviso de e-mail', async () => {
    renderView({ emailVerified: false })
    expect(
      await screen.findByRole('heading', { name: 'Criar a empresa' }),
    ).toBeDefined()
    expect(await screen.findByText('Passo 2 de 2')).toBeDefined()
    expect(screen.getByText('Confirme seu e-mail')).toBeDefined()
    expect(screen.getByText(/Mandamos um link para ana@x\.dev\./)).toBeDefined()
    expect(screen.getByText('Já vem contratada como Diretoria.')).toBeDefined()
  })

  it('quem já tem empresa não vê o "Passo 2 de 2"', async () => {
    renderView({ companies: [{ companyId: 'c0', name: 'Acme' }] })
    await screen.findByRole('heading', { name: 'Criar a empresa' })
    await waitFor(() => expect(getSession).toHaveBeenCalled())
    expect(screen.queryByText('Passo 2 de 2')).toBeNull()
    expect(screen.queryByText('Confirme seu e-mail')).toBeNull()
  })

  it('valida o nome', async () => {
    renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Criar empresa' }),
    )
    expect(await screen.findByText('Dê um nome à empresa.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('cria, guarda a escolha e mostra "A Capri chegou"', async () => {
    post.mockResolvedValueOnce({
      data: { companyId: 'c1', membershipId: 'm1' },
    })
    renderView()
    fireEvent.change(await screen.findByLabelText('Nome da empresa'), {
      target: { value: '  Capricorn Labs ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))

    expect(
      await screen.findByRole('heading', { name: 'A Capri chegou' }),
    ).toBeDefined()
    expect(post).toHaveBeenCalledWith('/companies', { name: 'Capricorn Labs' })
    expect(screen.getByText('Capricorn Labs · Dono')).toBeDefined()
    expect(
      screen
        .getByRole('link', { name: 'Convidar pessoas' })
        .getAttribute('href'),
    ).toBe('/settings/companies/c1/people')
    expect(useCompanyStore.getState().lastCompanyId).toBe('c1')
  })

  it('erro da API vira aviso', async () => {
    post.mockRejectedValueOnce(apiError(422, 'invalid_request'))
    renderView()
    fireEvent.change(await screen.findByLabelText('Nome da empresa'), {
      target: { value: 'Capricorn Labs' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))
    expect(
      await screen.findByText('Confira os campos e tente de novo.'),
    ).toBeDefined()
  })
})
