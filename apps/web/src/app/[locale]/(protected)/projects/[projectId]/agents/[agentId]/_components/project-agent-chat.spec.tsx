import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useCurrentCompany } from '@/hooks/use-current-company'
import { api } from '@/lib/api/client'
import { agentDetail } from '@/testing/agent-fixtures'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { ProjectAgentChat } from './project-agent-chat'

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

const get = vi.mocked(api.get)
const membership = (companyId: string, projectIds: string[]) => ({
  companyId,
  name: companyId,
  role: 'member' as const,
  projectIds,
})

function mockApi() {
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/messages')) {
      return {
        data: { messages: [], runner: { online: true, stoppedAgents: 0 } },
      }
    }
    return { data: agentDetail({ id: 'a1', name: 'Iara' }) }
  })
}

describe('ProjectAgentChat', () => {
  beforeEach(() => {
    get.mockReset()
    // a empresa dona do projeto, mesmo não sendo a escolhida no seletor
    vi.mocked(useCurrentCompany).mockReturnValue({
      company: membership('c0', []),
      companies: [membership('c0', []), membership('c1', ['p1'])],
      isLoading: false,
    })
  })

  it('chat page shows the hired agent name instead of Capri', async () => {
    mockApi()
    renderWithProviders(<ProjectAgentChat projectId="p1" agentId="a1" />)

    expect(screen.getByText('Carregando o agente…')).toBeDefined()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iara' }),
    ).toBeDefined()
    expect(screen.getByPlaceholderText('Mensagem para Iara')).toBeDefined()
    expect(screen.queryByText('Capri')).toBeNull()
    expect(get).toHaveBeenCalledWith('/companies/c1/agents/a1')
  })

  it('agent failure shows a retry', async () => {
    get.mockRejectedValueOnce(apiError(404, 'not_found'))
    renderWithProviders(<ProjectAgentChat projectId="p1" agentId="a1" />)

    expect(
      await screen.findByText('Não deu para carregar o agente.'),
    ).toBeDefined()
    mockApi()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Iara' }),
    ).toBeDefined()
  })

  it('without the project in any membership uses the current company', async () => {
    mockApi()
    vi.mocked(useCurrentCompany).mockReturnValue({
      company: membership('c0', []),
      companies: [membership('c0', [])],
      isLoading: false,
    })
    renderWithProviders(<ProjectAgentChat projectId="p1" agentId="a1" />)
    expect(await screen.findByRole('heading', { name: 'Iara' })).toBeDefined()
    expect(get).toHaveBeenCalledWith('/companies/c0/agents/a1')
  })
})
