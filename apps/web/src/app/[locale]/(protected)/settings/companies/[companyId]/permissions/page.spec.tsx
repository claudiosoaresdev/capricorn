import { describe, expect, it, vi } from 'vitest'

import AgentPermissionsPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(
    async () => (key: string) => `company.permissions.${key}`,
  ),
}))
vi.mock('./_components/agent-permissions-view', () => ({
  AgentPermissionsView: () => null,
}))

const params = Promise.resolve({ locale: 'pt-BR', companyId: 'c1' })

describe('página Permissões dos agentes', () => {
  it('título da aba e a tela da empresa da URL', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'company.permissions.title',
    })
    const page = await AgentPermissionsPage({ params } as never)
    expect(page.props).toEqual({ companyId: 'c1' })
  })
})
