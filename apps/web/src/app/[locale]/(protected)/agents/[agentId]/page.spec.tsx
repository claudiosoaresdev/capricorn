import { describe, expect, it, vi } from 'vitest'

import AgentProfilePage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `agentProfile.${key}`),
}))
vi.mock('./_components/agent-profile-view', () => ({
  AgentProfileView: () => null,
}))

const params = Promise.resolve({ locale: 'pt-BR', agentId: 'a1' })

describe('página Ficha do agente', () => {
  it('título da aba e a ficha do agente da URL', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'agentProfile.title',
    })
    const page = await AgentProfilePage({ params } as never)
    expect(page.props).toEqual({ agentId: 'a1' })
  })
})
