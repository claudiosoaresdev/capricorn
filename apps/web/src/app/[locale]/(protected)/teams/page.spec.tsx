import { describe, expect, it, vi } from 'vitest'

import TeamsPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `teams.${key}`),
}))
vi.mock('./_components/teams-view', () => ({ TeamsView: () => null }))

const params = Promise.resolve({ locale: 'pt-BR' })

describe('página Equipes e squads', () => {
  it('título da aba e a tela do organograma', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'teams.title',
    })
    const page = await TeamsPage({ params } as never)
    expect(page.type).toBeTypeOf('function')
  })
})
